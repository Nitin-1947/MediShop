import express from 'express';
import cors from 'cors';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import {
  signJwt,
  authenticateJwt,
  optionalJwt,
  requireRole,
  getDefaultRedirectForRole
} from './middleware/auth.js';
import { loadDatabase, saveDatabase } from './db/store.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Upload directory & static serving for customer prescription previews
const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}
app.use('/uploads', express.static(uploadDir));

const ALLOWED_OCR_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'application/pdf'
]);

const ocrStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const extMap = {
      'image/jpeg': '.jpg',
      'image/jpg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
      'application/pdf': '.pdf'
    };
    const safeExt = extMap[file.mimetype] || path.extname(file.originalname || '').toLowerCase() || '.bin';
    const rand = crypto.randomBytes(6).toString('hex');
    cb(null, `ocr-${Date.now()}-${rand}${safeExt}`);
  }
});

const upload = multer({ dest: uploadDir });
const uploadOcrMulter = multer({
  storage: ocrStorage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_OCR_MIMES.has((file.mimetype || '').toLowerCase())) {
      const err = new Error('Unsupported file format. Please upload a JPEG, PNG, WEBP image or PDF document.');
      err.statusCode = 400;
      return cb(err);
    }
    cb(null, true);
  }
});

// Helper: Offset date in YYYY-MM-DD relative to today
function getDateOffsetDays(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().split('T')[0];
}

// ============================================================================
// PERSISTENT RELATIONAL DATABASE (File-Backed Store + PostGIS SQL Mirror)
// Default Geospatial Center: Indore, Madhya Pradesh (22.7196, 75.8577)
// ============================================================================
const DEFAULT_CITY_CENTER = { lat: 22.7196, lng: 75.8577, pincode: '452001', city_zone: 'Indore Central' };

function createInitialDatabaseSeed() {
  const seedUsers = [
  {
    id: '11111111-1111-4111-8111-111111111101',
    full_name: 'Nitin Singh',
    phone: '9845012345',
    email: 'nitin.singh@example.in',
    role: 'customer',
    pincode: '452010',
    lat: 22.7196,
    lng: 75.8577,
    created_at: new Date(Date.now() - 30 * 86400000).toISOString()
  },
  {
    id: '22222222-2222-4222-8222-222222222201',
    full_name: 'Chirag Sharma',
    phone: '9845022334',
    email: 'chirag@sanjivanichemist.in',
    role: 'shop_owner',
    pincode: '452010',
    created_at: new Date(Date.now() - 60 * 86400000).toISOString()
  },
  {
    id: '22222222-2222-4222-8222-222222222202',
    full_name: 'Apollo Retail Ops',
    phone: '7312525678',
    email: 'hub.palasia@apollopharmacy.in',
    role: 'shop_owner',
    pincode: '452001',
    created_at: new Date(Date.now() - 90 * 86400000).toISOString()
  },
  {
    id: '22222222-2222-4222-8222-222222222203',
    full_name: 'Dinesh Patel',
    phone: '9845144556',
    email: 'ganesh.bhawarkua@medishop.in',
    role: 'shop_owner',
    pincode: '452001',
    created_at: new Date(Date.now() - 45 * 86400000).toISOString()
  },
  {
    id: '22222222-2222-4222-8222-222222222204',
    full_name: 'Rajeev Nambiar',
    phone: '9448033445',
    email: 'rajeev@medplusrajwada.in',
    role: 'shop_owner',
    pincode: '452002',
    created_at: new Date(Date.now() - 50 * 86400000).toISOString()
  },
  {
    id: '22222222-2222-4222-8222-222222222205',
    full_name: 'Meera Krishnan',
    phone: '9900112233',
    email: 'meera@arogyalig.in',
    role: 'shop_owner',
    pincode: '452011',
    created_at: new Date(Date.now() - 1 * 86400000).toISOString()
  },
  {
    id: '33333333-3333-4333-8333-333333333301',
    full_name: 'Dr. Kavitha Deshpande, M.Pharm',
    phone: '9000000001',
    email: 'kavitha.fda@mp.gov.in',
    role: 'admin',
    badge_id: 'FDA-MP-INSP-042',
    department: 'Madhya Pradesh State Drugs Control Department (FDA)',
    pincode: '452001',
    created_at: new Date(Date.now() - 180 * 86400000).toISOString()
  }
];

// 2. MEDICINES MASTER (schedule_type: 'OTC' | 'H' | 'H1' | 'X')
const seedMedicines = [
  {
    id: 'med-1',
    brand_name: 'Augmentin 625 Duo',
    generic_salt: 'Amoxicillin (500mg) + Clavulanic Acid (125mg)',
    manufacturer: 'GlaxoSmithKline (GSK)',
    mrp: 204.50,
    schedule_type: 'H',
    pack_size: '10 Tablets per strip',
    category: 'Antibiotic',
    description: 'Broad spectrum penicillin antibiotic with beta-lactamase inhibitor.',
    is_banned: false
  },
  {
    id: 'med-2',
    brand_name: 'Amoxyclav 625',
    generic_salt: 'Amoxicillin (500mg) + Clavulanic Acid (125mg)',
    manufacturer: 'Abbott Healthcare',
    mrp: 162.00,
    schedule_type: 'H',
    pack_size: '10 Tablets per strip',
    category: 'Antibiotic',
    description: 'Bioequivalent generic alternative to Augmentin 625 with identical therapeutic efficacy.',
    is_banned: false
  },
  {
    id: 'med-3',
    brand_name: 'Dolo 650',
    generic_salt: 'Paracetamol (650mg)',
    manufacturer: 'Micro Labs Ltd',
    mrp: 34.50,
    schedule_type: 'OTC',
    pack_size: '15 Tablets per strip',
    category: 'Analgesic',
    description: 'Standard rapid fever and mild-to-moderate body pain relief.',
    is_banned: false
  },
  {
    id: 'med-4',
    brand_name: 'Crocin 650 Advance',
    generic_salt: 'Paracetamol (650mg)',
    manufacturer: 'GlaxoSmithKline (GSK)',
    mrp: 32.00,
    schedule_type: 'OTC',
    pack_size: '15 Tablets per strip',
    category: 'Analgesic',
    description: 'Fast-release formulation paracetamol with Optizorb technology.',
    is_banned: false
  },
  {
    id: 'med-5',
    brand_name: 'Pan-D Capsule',
    generic_salt: 'Pantoprazole (40mg) + Domperidone (30mg)',
    manufacturer: 'Alkem Laboratories',
    mrp: 199.00,
    schedule_type: 'H',
    pack_size: '15 Capsules per strip',
    category: 'Gastrointestinal',
    description: 'Proton pump inhibitor with prokinetic agent for acid reflux and nausea.',
    is_banned: false
  },
  {
    id: 'med-6',
    brand_name: 'Pantocid DSR',
    generic_salt: 'Pantoprazole (40mg) + Domperidone (30mg)',
    manufacturer: 'Sun Pharmaceutical',
    mrp: 185.00,
    schedule_type: 'H',
    pack_size: '10 Capsules per strip',
    category: 'Gastrointestinal',
    description: 'Sustained release pantoprazole + domperidone generic substitute.',
    is_banned: false
  },
  {
    id: 'med-7',
    brand_name: 'Azithral 500',
    generic_salt: 'Azithromycin (500mg)',
    manufacturer: 'Alembic Pharmaceuticals',
    mrp: 125.00,
    schedule_type: 'H1',
    pack_size: '5 Tablets per strip',
    category: 'Antibiotic',
    description: 'Schedule H1 macrolide antibiotic requiring prescription & register audit.',
    is_banned: false
  },
  {
    id: 'med-8',
    brand_name: 'Zady 500',
    generic_salt: 'Azithromycin (500mg)',
    manufacturer: 'Mankind Pharma',
    mrp: 98.00,
    schedule_type: 'H1',
    pack_size: '5 Tablets per strip',
    category: 'Antibiotic',
    description: 'Affordable Schedule H1 bioequivalent substitute for Azithral 500.',
    is_banned: false
  },
  {
    id: 'med-9',
    brand_name: 'Montair-LC',
    generic_salt: 'Montelukast (10mg) + Levocetirizine (5mg)',
    manufacturer: 'Cipla Ltd',
    mrp: 198.00,
    schedule_type: 'H',
    pack_size: '10 Tablets per strip',
    category: 'Anti-Allergic',
    description: 'Leukotriene receptor antagonist + antihistamine for allergic rhinitis.',
    is_banned: false
  },
  {
    id: 'med-10',
    brand_name: 'Monticope',
    generic_salt: 'Montelukast (10mg) + Levocetirizine (5mg)',
    manufacturer: 'Mankind Pharma',
    mrp: 120.00,
    schedule_type: 'H',
    pack_size: '10 Tablets per strip',
    category: 'Anti-Allergic',
    description: 'Generic substitute providing identical anti-allergic relief at 40% lower MRP.',
    is_banned: false
  },
  {
    id: 'med-11',
    brand_name: 'Glycomet-GP 1',
    generic_salt: 'Metformin (500mg) + Glimepiride (1mg)',
    manufacturer: 'USV Private Ltd',
    mrp: 110.00,
    schedule_type: 'H',
    pack_size: '15 Tablets per strip',
    category: 'Cardiovascular',
    description: 'Dual antidiabetic combination for Type 2 Diabetes Mellitus management.',
    is_banned: false
  },
  {
    id: 'med-12',
    brand_name: 'Telma 40',
    generic_salt: 'Telmisartan (40mg)',
    manufacturer: 'Glenmark Pharmaceuticals',
    mrp: 145.00,
    schedule_type: 'H',
    pack_size: '15 Tablets per strip',
    category: 'Cardiovascular',
    description: 'Angiotensin II receptor blocker (ARB) for blood pressure control.',
    is_banned: false
  },
  {
    id: 'med-13',
    brand_name: 'Telmikind 40',
    generic_salt: 'Telmisartan (40mg)',
    manufacturer: 'Mankind Pharma',
    mrp: 65.00,
    schedule_type: 'H',
    pack_size: '10 Tablets per strip',
    category: 'Cardiovascular',
    description: 'High-value generic substitute for Telma 40 with significant cost savings.',
    is_banned: false
  },
  {
    id: 'med-14',
    brand_name: 'ORS Prolyte WHO Sachet',
    generic_salt: 'Oral Rehydration Salts (WHO Formula)',
    manufacturer: 'Cipla Ltd',
    mrp: 22.50,
    schedule_type: 'OTC',
    pack_size: '21.8g Powder Sachet',
    category: 'OTC',
    description: 'WHO-compliant oral rehydration formulation for dehydration.',
    is_banned: false
  },
  {
    id: 'med-15',
    brand_name: 'Shelcal 500',
    generic_salt: 'Calcium (500mg) + Vitamin D3 (250 IU)',
    manufacturer: 'Torrent Pharmaceuticals',
    mrp: 131.00,
    schedule_type: 'OTC',
    pack_size: '15 Tablets per strip',
    category: 'OTC',
    description: 'Essential elemental calcium with cholecalciferol for bone strength.',
    is_banned: false
  },
  {
    id: 'med-16',
    brand_name: 'Becosules Z Capsules',
    generic_salt: 'Vitamin B-Complex + Vitamin C + Zinc',
    manufacturer: 'Pfizer India Ltd',
    mrp: 52.00,
    schedule_type: 'OTC',
    pack_size: '20 Capsules per strip',
    category: 'OTC',
    description: 'Therapeutic vitamin B-complex with zinc for immunity.',
    is_banned: false
  },
  {
    id: 'med-17',
    brand_name: 'Volini Pain Relief Gel',
    generic_salt: 'Diclofenac Diethylamine + Linseed Oil',
    manufacturer: 'Sun Pharma Consumer Healthcare',
    mrp: 145.00,
    schedule_type: 'OTC',
    pack_size: '30g Gel Tube',
    category: 'Analgesic',
    description: 'Deep penetrating joint, muscular, and backache pain relief gel.',
    is_banned: false
  },
  {
    id: 'med-18',
    brand_name: 'Alprazolam 0.25 (Schedule H1)',
    generic_salt: 'Alprazolam (0.25mg)',
    manufacturer: 'Torrent Pharmaceuticals',
    mrp: 38.00,
    schedule_type: 'H1',
    pack_size: '10 Tablets per strip',
    category: 'Psychotropic',
    description: 'Schedule H1 psychotropic drug strictly requiring verified physical doctor prescription & register entry.',
    is_banned: false
  },
  {
    id: 'med-19',
    brand_name: 'Nimesulide + Paracetamol Pediatric Drops',
    generic_salt: 'Nimesulide (50mg) + Paracetamol (125mg)',
    manufacturer: 'Unregistered Local Formulator',
    mrp: 58.00,
    schedule_type: 'X',
    pack_size: '60ml Suspension Bottle',
    category: 'Banned FDC',
    description: 'PROHIBITED under CDSCO Gazette G.S.R. 212(E) — hepatotoxic risk in children.',
    is_banned: true
  },
  {
    id: 'med-20',
    brand_name: 'Digene Mint Acidity & Gas Chewables',
    generic_salt: 'Magnesium Hydroxide + Simethicone + Aluminium Hydroxide',
    manufacturer: 'Abbott Healthcare',
    mrp: 48.00,
    schedule_type: 'OTC',
    pack_size: '15 Chewable Tablets',
    category: 'Gastrointestinal',
    description: 'OTC antacid & antiflatulent for rapid acidity, heartburn, and gas relief.',
    otc_usage_note: 'Chew 1–2 tablets after meals or at bedtime for mild acidity and gas.',
    otc_safety_warning: 'Adults 18+ only. Do not exceed 8 tablets in 24 hours; consult a doctor if heartburn persists.',
    is_banned: false
  },
  {
    id: 'med-21',
    brand_name: 'Otrivin Oxy Fast Relief Nasal Drops',
    generic_salt: 'Oxymetazoline Hydrochloride (0.05% w/v)',
    manufacturer: 'Haleon (GSK Consumer)',
    mrp: 95.00,
    schedule_type: 'OTC',
    pack_size: '10ml Nasal Dropper Bottle',
    category: 'Anti-Allergic',
    description: 'OTC topical nasal decongestant for blocked nose due to common cold or sinusitis.',
    otc_usage_note: '1–2 drops in each nostril up to 2 times daily for nasal congestion.',
    otc_safety_warning: 'Adults 18+ only. Do not use for more than 5 consecutive days to avoid rebound congestion.',
    is_banned: false
  }
];

// 3. SHOPS TABLE (Indore, Madhya Pradesh — Vijay Nagar, Palasia, Bhawarkua, Rajwada, LIG Square)
const seedShops = [
  {
    id: 'shop-1',
    owner_id: '22222222-2222-4222-8222-222222222201',
    shop_name: 'Sanjivani 24/7 Medico & Chemist',
    address: 'Shop #12, Vijay Nagar Square, AB Road, Indore, MP',
    pincode: '452010',
    city_zone: 'Vijay Nagar',
    lat: 22.7533,
    lng: 75.8937,
    drug_license_no: 'MP-IND-DL-2023-88219',
    pharmacist_reg_no: 'MPPC-REG-44102',
    license_doc_url: '/docs/licenses/mp-ind-88219-form20b.pdf',
    verification_status: 'verified',
    is_open: true,
    is_24_7: true,
    flat_store_discount: 14.00,
    rating: 4.8,
    reviews_count: 142,
    created_at: new Date(Date.now() - 60 * 86400000).toISOString()
  },
  {
    id: 'shop-2',
    owner_id: '22222222-2222-4222-8222-222222222202',
    shop_name: 'Apollo Pharmacy Super Hub (Palasia)',
    address: 'Plot 42, 56 Dukan Road, New Palasia, Indore, MP',
    pincode: '452001',
    city_zone: 'Palasia',
    lat: 22.7244,
    lng: 75.8839,
    drug_license_no: 'MP-IND-DL-2021-34901',
    pharmacist_reg_no: 'MPPC-REG-29110',
    license_doc_url: '/docs/licenses/mp-ind-34901-form21b.pdf',
    verification_status: 'verified',
    is_open: true,
    is_24_7: true,
    flat_store_discount: 16.00,
    rating: 4.7,
    reviews_count: 289,
    created_at: new Date(Date.now() - 90 * 86400000).toISOString()
  },
  {
    id: 'shop-3',
    owner_id: '22222222-2222-4222-8222-222222222203',
    shop_name: 'Shree Ganesh Medical & Surgical',
    address: 'Bhawarkua Main Road, Near Tower Square, Indore, MP',
    pincode: '452001',
    city_zone: 'Bhawarkua',
    lat: 22.6926,
    lng: 75.8676,
    drug_license_no: 'MP-IND-DL-2019-99412',
    pharmacist_reg_no: 'MPPC-REG-18442',
    license_doc_url: '/docs/licenses/mp-ind-99412-form20b.pdf',
    verification_status: 'verified',
    is_open: true,
    is_24_7: false,
    flat_store_discount: 22.00,
    rating: 4.9,
    reviews_count: 312,
    created_at: new Date(Date.now() - 45 * 86400000).toISOString()
  },
  {
    id: 'shop-4',
    owner_id: '22222222-2222-4222-8222-222222222204',
    shop_name: 'MedPlus Discount Pharmacy (Rajwada)',
    address: 'MG Road, Near Rajwada Palace, Indore, MP',
    pincode: '452002',
    city_zone: 'Rajwada',
    lat: 22.7177,
    lng: 75.8545,
    drug_license_no: 'MP-IND-DL-2020-11204',
    pharmacist_reg_no: 'MPPC-REG-31008',
    license_doc_url: '/docs/licenses/mp-ind-11204-form20b.pdf',
    verification_status: 'verified',
    is_open: true,
    is_24_7: false,
    flat_store_discount: 20.00,
    rating: 4.5,
    reviews_count: 184,
    created_at: new Date(Date.now() - 50 * 86400000).toISOString()
  },
  {
    id: 'shop-5',
    owner_id: '22222222-2222-4222-8222-222222222205',
    shop_name: 'Arogya Jan Aushadhi Kendra (LIG)',
    address: 'LIG Square, Ring Road, Indore, MP',
    pincode: '452011',
    city_zone: 'LIG Square',
    lat: 22.7347,
    lng: 75.8907,
    drug_license_no: 'MP-IND-DL-2026-55019',
    pharmacist_reg_no: 'MPPC-REG-77801',
    license_doc_url: '/docs/licenses/mp-ind-55019-form20b-pending.pdf',
    verification_status: 'pending', // EXCLUDED FROM CUSTOMER SEARCH UNTIL ADMIN VERIFIES!
    is_open: true,
    is_24_7: false,
    flat_store_discount: 25.00,
    rating: 5.0,
    reviews_count: 0,
    created_at: new Date(Date.now() - 1 * 86400000).toISOString()
  }
];

// 4. SHOP INVENTORY (Tenant-isolated by shop_id)
const seedShopInventory = [
  // shop-1: Sanjivani 24/7
  { id: 'inv-1', shop_id: 'shop-1', medicine_id: 'med-1', selling_price: 175.87, discount_percent: 14.00, stock_qty: 45, batch_no: 'AG-9021', expiry_date: getDateOffsetDays(380), authenticity_status: 'VERIFIED_AUTHENTIC', wholesaler_dl: 'KA-WH-88902' },
  { id: 'inv-2', shop_id: 'shop-1', medicine_id: 'med-3', selling_price: 29.33, discount_percent: 15.00, stock_qty: 120, batch_no: 'DL-4412', expiry_date: getDateOffsetDays(420), authenticity_status: 'VERIFIED_AUTHENTIC', wholesaler_dl: 'KA-WH-88902' },
  { id: 'inv-3', shop_id: 'shop-1', medicine_id: 'med-5', selling_price: 171.14, discount_percent: 14.00, stock_qty: 35, batch_no: 'PD-1189', expiry_date: getDateOffsetDays(290), authenticity_status: 'VERIFIED_AUTHENTIC', wholesaler_dl: 'KA-WH-88902' },
  { id: 'inv-4', shop_id: 'shop-1', medicine_id: 'med-7', selling_price: 107.50, discount_percent: 14.00, stock_qty: 28, batch_no: 'AZ-5561', expiry_date: getDateOffsetDays(310), authenticity_status: 'VERIFIED_AUTHENTIC', wholesaler_dl: 'KA-WH-88902' },
  { id: 'inv-5', shop_id: 'shop-1', medicine_id: 'med-9', selling_price: 170.28, discount_percent: 14.00, stock_qty: 18, batch_no: 'ML-3390', expiry_date: getDateOffsetDays(240), authenticity_status: 'VERIFIED_AUTHENTIC', wholesaler_dl: 'KA-WH-88902' },
  { id: 'inv-6', shop_id: 'shop-1', medicine_id: 'med-11', selling_price: 94.60, discount_percent: 14.00, stock_qty: 60, batch_no: 'GP-9811', expiry_date: getDateOffsetDays(400), authenticity_status: 'VERIFIED_AUTHENTIC', wholesaler_dl: 'KA-WH-88902' },
  { id: 'inv-7', shop_id: 'shop-1', medicine_id: 'med-12', selling_price: 124.70, discount_percent: 14.00, stock_qty: 40, batch_no: 'TL-7740', expiry_date: getDateOffsetDays(360), authenticity_status: 'VERIFIED_AUTHENTIC', wholesaler_dl: 'KA-WH-88902' },
  { id: 'inv-8', shop_id: 'shop-1', medicine_id: 'med-14', selling_price: 19.35, discount_percent: 14.00, stock_qty: 100, batch_no: 'OR-1002', expiry_date: getDateOffsetDays(500), authenticity_status: 'VERIFIED_AUTHENTIC', wholesaler_dl: 'KA-WH-88902' },
  { id: 'inv-9', shop_id: 'shop-1', medicine_id: 'med-15', selling_price: 98.25, discount_percent: 25.00, stock_qty: 50, batch_no: 'SH-2210', expiry_date: getDateOffsetDays(38), authenticity_status: 'VERIFIED_AUTHENTIC', wholesaler_dl: 'KA-WH-88902' },
  { id: 'inv-10', shop_id: 'shop-1', medicine_id: 'med-18', selling_price: 32.68, discount_percent: 14.00, stock_qty: 12, batch_no: 'AL-1904', expiry_date: getDateOffsetDays(210), authenticity_status: 'VERIFIED_AUTHENTIC', wholesaler_dl: 'KA-WH-88902' },

  // shop-2: Apollo Pharmacy Super Hub
  { id: 'inv-11', shop_id: 'shop-2', medicine_id: 'med-1', selling_price: 167.69, discount_percent: 18.00, stock_qty: 50, batch_no: 'AG-9025', expiry_date: getDateOffsetDays(340), authenticity_status: 'VERIFIED_AUTHENTIC', wholesaler_dl: 'KA-WH-10200' },
  { id: 'inv-12', shop_id: 'shop-2', medicine_id: 'med-3', selling_price: 28.98, discount_percent: 16.00, stock_qty: 150, batch_no: 'DL-4420', expiry_date: getDateOffsetDays(510), authenticity_status: 'VERIFIED_AUTHENTIC', wholesaler_dl: 'KA-WH-10200' },
  { id: 'inv-13', shop_id: 'shop-2', medicine_id: 'med-4', selling_price: 26.88, discount_percent: 16.00, stock_qty: 90, batch_no: 'CR-7721', expiry_date: getDateOffsetDays(480), authenticity_status: 'VERIFIED_AUTHENTIC', wholesaler_dl: 'KA-WH-10200' },
  { id: 'inv-14', shop_id: 'shop-2', medicine_id: 'med-5', selling_price: 149.25, discount_percent: 25.00, stock_qty: 20, batch_no: 'PD-1199', expiry_date: getDateOffsetDays(45), authenticity_status: 'VERIFIED_AUTHENTIC', wholesaler_dl: 'KA-WH-10200' },
  { id: 'inv-15', shop_id: 'shop-2', medicine_id: 'med-8', selling_price: 76.44, discount_percent: 22.00, stock_qty: 35, batch_no: 'ZD-1120', expiry_date: getDateOffsetDays(330), authenticity_status: 'VERIFIED_AUTHENTIC', wholesaler_dl: 'KA-WH-10200' },
  { id: 'inv-16', shop_id: 'shop-2', medicine_id: 'med-14', selling_price: 18.90, discount_percent: 16.00, stock_qty: 80, batch_no: 'OR-1008', expiry_date: getDateOffsetDays(520), authenticity_status: 'VERIFIED_AUTHENTIC', wholesaler_dl: 'KA-WH-10200' },

  // shop-3: Shree Ganesh Medical
  { id: 'inv-17', shop_id: 'shop-3', medicine_id: 'med-2', selling_price: 116.64, discount_percent: 28.00, stock_qty: 60, batch_no: 'AC-3320', expiry_date: getDateOffsetDays(400), authenticity_status: 'VERIFIED_AUTHENTIC', wholesaler_dl: 'KA-WH-44109' },
  { id: 'inv-18', shop_id: 'shop-3', medicine_id: 'med-3', selling_price: 25.88, discount_percent: 25.00, stock_qty: 180, batch_no: 'DL-4450', expiry_date: getDateOffsetDays(520), authenticity_status: 'VERIFIED_AUTHENTIC', wholesaler_dl: 'KA-WH-44109' },
  { id: 'inv-19', shop_id: 'shop-3', medicine_id: 'med-6', selling_price: 129.50, discount_percent: 30.00, stock_qty: 40, batch_no: 'PT-2011', expiry_date: getDateOffsetDays(390), authenticity_status: 'VERIFIED_AUTHENTIC', wholesaler_dl: 'KA-WH-44109' },
  { id: 'inv-20', shop_id: 'shop-3', medicine_id: 'med-8', selling_price: 68.60, discount_percent: 30.00, stock_qty: 50, batch_no: 'ZD-1130', expiry_date: getDateOffsetDays(310), authenticity_status: 'VERIFIED_AUTHENTIC', wholesaler_dl: 'KA-WH-44109' },
  { id: 'inv-21', shop_id: 'shop-3', medicine_id: 'med-10', selling_price: 81.60, discount_percent: 32.00, stock_qty: 45, batch_no: 'MC-4401', expiry_date: getDateOffsetDays(350), authenticity_status: 'VERIFIED_AUTHENTIC', wholesaler_dl: 'KA-WH-44109' },
  { id: 'inv-22', shop_id: 'shop-3', medicine_id: 'med-13', selling_price: 42.25, discount_percent: 35.00, stock_qty: 70, batch_no: 'TK-5501', expiry_date: getDateOffsetDays(420), authenticity_status: 'VERIFIED_AUTHENTIC', wholesaler_dl: 'KA-WH-44109' },

  // shop-4: MedPlus CMH (Has 1 EXPIRED batch + 1 prohibited / NSQ batch for Admin Compliance Monitor!)
  { id: 'inv-23', shop_id: 'shop-4', medicine_id: 'med-1', selling_price: 159.51, discount_percent: 22.00, stock_qty: 30, batch_no: 'AG-9035', expiry_date: getDateOffsetDays(300), authenticity_status: 'VERIFIED_AUTHENTIC', wholesaler_dl: 'KA-WH-11200' },
  { id: 'inv-24', shop_id: 'shop-4', medicine_id: 'med-3', selling_price: 25.88, discount_percent: 25.00, stock_qty: 110, batch_no: 'DL-4444', expiry_date: getDateOffsetDays(450), authenticity_status: 'VERIFIED_AUTHENTIC', wholesaler_dl: 'KA-WH-11200' },
  { id: 'inv-25', shop_id: 'shop-4', medicine_id: 'med-5', selling_price: 159.20, discount_percent: 20.00, stock_qty: 40, batch_no: 'PD-1205', expiry_date: getDateOffsetDays(-12), authenticity_status: 'VERIFIED_AUTHENTIC', wholesaler_dl: 'KA-WH-11200' }, // EXPIRED 12 days ago!
  { id: 'inv-26', shop_id: 'shop-4', medicine_id: 'med-7', selling_price: 100.00, discount_percent: 20.00, stock_qty: 14, batch_no: 'NSQ-AZ-2024-99', expiry_date: getDateOffsetDays(180), authenticity_status: 'SUSPECT_NSQ', wholesaler_dl: 'UNVERIFIED-CASH' },
  { id: 'inv-27', shop_id: 'shop-4', medicine_id: 'med-19', selling_price: 58.00, discount_percent: 0.00, stock_qty: 16, batch_no: 'NIM-PED-404', expiry_date: getDateOffsetDays(150), authenticity_status: 'PROHIBITED_SALE', wholesaler_dl: 'LOCAL-DISTRIBUTOR' },

  // shop-5: Arogya Jan Aushadhi Kendra (Pending verification gate!)
  { id: 'inv-28', shop_id: 'shop-5', medicine_id: 'med-1', selling_price: 153.38, discount_percent: 25.00, stock_qty: 40, batch_no: 'AG-5501', expiry_date: getDateOffsetDays(360), authenticity_status: 'VERIFIED_AUTHENTIC', wholesaler_dl: 'KA-WH-55001' },
  { id: 'inv-29', shop_id: 'shop-5', medicine_id: 'med-3', selling_price: 25.88, discount_percent: 25.00, stock_qty: 90, batch_no: 'DL-5502', expiry_date: getDateOffsetDays(400), authenticity_status: 'VERIFIED_AUTHENTIC', wholesaler_dl: 'KA-WH-55001' },

  // Verified OTC Cold & Acidity stock across verified shops for AI Health Assistant PostGIS lookup
  { id: 'inv-30', shop_id: 'shop-1', medicine_id: 'med-20', selling_price: 41.28, discount_percent: 14.00, stock_qty: 75, batch_no: 'DG-1010', expiry_date: getDateOffsetDays(360), authenticity_status: 'VERIFIED_AUTHENTIC', wholesaler_dl: 'KA-WH-88902' },
  { id: 'inv-31', shop_id: 'shop-1', medicine_id: 'med-21', selling_price: 81.70, discount_percent: 14.00, stock_qty: 40, batch_no: 'OT-2020', expiry_date: getDateOffsetDays(330), authenticity_status: 'VERIFIED_AUTHENTIC', wholesaler_dl: 'KA-WH-88902' },
  { id: 'inv-32', shop_id: 'shop-2', medicine_id: 'med-20', selling_price: 40.32, discount_percent: 16.00, stock_qty: 60, batch_no: 'DG-1011', expiry_date: getDateOffsetDays(390), authenticity_status: 'VERIFIED_AUTHENTIC', wholesaler_dl: 'KA-WH-10200' },
  { id: 'inv-33', shop_id: 'shop-2', medicine_id: 'med-21', selling_price: 79.80, discount_percent: 16.00, stock_qty: 55, batch_no: 'OT-2021', expiry_date: getDateOffsetDays(400), authenticity_status: 'VERIFIED_AUTHENTIC', wholesaler_dl: 'KA-WH-10200' },
  { id: 'inv-34', shop_id: 'shop-3', medicine_id: 'med-20', selling_price: 36.00, discount_percent: 25.00, stock_qty: 80, batch_no: 'DG-1012', expiry_date: getDateOffsetDays(410), authenticity_status: 'VERIFIED_AUTHENTIC', wholesaler_dl: 'KA-WH-44109' }
];

// 5. PICKUP HOLDS (1-Hour Reservation Queue)
const seedPickupHolds = [
  {
    id: 'hold-1',
    hold_code: 'HLD-894102',
    customer_id: '11111111-1111-4111-8111-111111111101',
    customer_name: 'Nitin Singh',
    customer_phone: '9845012345',
    shop_id: 'shop-1',
    shop_name: 'Sanjivani 24/7 Medico & Chemist',
    shop_address: 'Shop #12, Vijay Nagar Square, AB Road, Indore, MP',
    items: [
      { medicine_id: 'med-1', brand_name: 'Augmentin 625 Duo', qty: 1, mrp: 204.50, discount_percent: 14.00, selling_price: 175.87, schedule_type: 'H' },
      { medicine_id: 'med-3', brand_name: 'Dolo 650', qty: 2, mrp: 34.50, discount_percent: 15.00, selling_price: 29.33, schedule_type: 'OTC' }
    ],
    prescription_url: '/uploads/rx-nitin-augmentin-sample.pdf',
    has_restricted_schedule: true,
    status: 'pending',
    total_mrp: 273.50,
    total_net_price: 234.53,
    total_savings: 38.97,
    created_at: new Date(Date.now() - 8 * 60 * 1000).toISOString(),
    expires_at: new Date(Date.now() + 52 * 60 * 1000).toISOString()
  },
  {
    id: 'hold-2',
    hold_code: 'HLD-771920',
    customer_id: '11111111-1111-4111-8111-111111111101',
    customer_name: 'Nitin Singh',
    customer_phone: '9845012345',
    shop_id: 'shop-1',
    shop_name: 'Sanjivani 24/7 Medico & Chemist',
    shop_address: 'Shop #12, Vijay Nagar Square, AB Road, Indore, MP',
    items: [
      { medicine_id: 'med-7', brand_name: 'Azithral 500', qty: 1, mrp: 125.00, discount_percent: 14.00, selling_price: 107.50, schedule_type: 'H1' }
    ],
    prescription_url: '/uploads/rx-dr-arvind-azithral.jpg',
    has_restricted_schedule: true,
    status: 'completed',
    total_mrp: 125.00,
    total_net_price: 107.50,
    total_savings: 17.50,
    created_at: new Date(Date.now() - 2 * 86400000).toISOString(),
    expires_at: new Date(Date.now() - 2 * 86400000 + 3600000).toISOString()
  }
];

// 6. COMPLIANCE LOGS (Audit trail for Admin / Drug Inspector Portal)
const seedComplianceLogs = [
  {
    id: 'log-1',
    shop_id: 'shop-1',
    shop_name: 'Sanjivani 24/7 Medico & Chemist',
    actor_user_id: '22222222-2222-4222-8222-222222222201',
    event_type: 'SCHEDULE_H1_DISPENSED',
    severity: 'INFO',
    details: { hold_code: 'HLD-771920', medicine: 'Azithral 500', schedule_type: 'H1', doctor_reg_no: 'KA-MED-49110', qty: 1 },
    notes: 'Dispensed Schedule H1 antibiotic after verifying uploaded prescription.',
    created_at: new Date(Date.now() - 2 * 86400000).toISOString()
  },
  {
    id: 'log-2',
    shop_id: 'shop-4',
    shop_name: 'MedPlus Discount Pharmacy (CMH)',
    actor_user_id: '33333333-3333-4333-8333-333333333301',
    event_type: 'SCHEDULE_H1_DISPENSED',
    severity: 'WARNING',
    details: { medicine: 'Alprazolam 0.25 / Azithral 500', monthly_h1_units: 148, threshold: 100 },
    notes: 'High-volume Schedule H1 dispensing spike detected (>100 units/month).',
    created_at: new Date(Date.now() - 18 * 3600000).toISOString()
  },
  {
    id: 'log-3',
    shop_id: 'shop-4',
    shop_name: 'MedPlus Discount Pharmacy (CMH)',
    actor_user_id: '33333333-3333-4333-8333-333333333301',
    event_type: 'EXPIRED_STOCK_FLAG',
    severity: 'CRITICAL',
    details: { medicine: 'Pan-D Capsule', batch_no: 'PD-1205', expired_days_ago: 12 },
    notes: 'Expired batch PD-1205 still present in POS inventory table.',
    created_at: new Date(Date.now() - 10 * 3600000).toISOString()
  },
  {
    id: 'log-4',
    shop_id: 'shop-4',
    shop_name: 'MedPlus Discount Pharmacy (CMH)',
    actor_user_id: '33333333-3333-4333-8333-333333333301',
    event_type: 'PROHIBITED_DRUG_FLAG',
    severity: 'CRITICAL',
    details: { medicine: 'Nimesulide + Paracetamol Pediatric Drops', batch_no: 'NIM-PED-404', gazette: 'G.S.R. 212(E)' },
    notes: 'Prohibited FDC and NSQ batch NSQ-AZ-2024-99 flagged during automated state FDA scan.',
    created_at: new Date(Date.now() - 6 * 3600000).toISOString()
  },
  {
    id: 'log-5',
    shop_id: 'shop-5',
    shop_name: 'Arogya Jan Aushadhi Kendra',
    actor_user_id: '22222222-2222-4222-8222-222222222205',
    event_type: 'KYC_SUBMITTED',
    severity: 'INFO',
    details: { drug_license_no: 'KA-BLR-DL-2026-55019', pharmacist_reg_no: 'KSPC-REG-77801' },
    notes: 'New pharmacy registration submitted for Drug Inspector verification.',
    created_at: new Date(Date.now() - 1 * 86400000).toISOString()
  }
];

// 7. BANNED / PROHIBITED DRUGS REGISTRY
const seedBannedDrugs = [
  {
    id: 'ban-1',
    drug_name: 'Nimesulide + Paracetamol Pediatric Drops',
    generic_salt: 'Nimesulide (50mg) + Paracetamol (125mg)',
    ban_type: 'PROHIBITED_FDC',
    gazette_ref: 'CDSCO Gazette G.S.R. 212(E)',
    reason: 'Prohibited fixed-dose combination causing severe pediatric hepatotoxicity.',
    severity: 'CRITICAL',
    batch_pattern: 'ALL_BATCHES',
    issued_by: 'Central Drugs Standard Control Organisation (CDSCO)',
    issued_at: new Date(Date.now() - 45 * 86400000).toISOString()
  },
  {
    id: 'ban-2',
    drug_name: 'PPA Cold-Stop Decongestant Tabs',
    generic_salt: 'Phenylpropanolamine (25mg) + Cetirizine',
    ban_type: 'PROHIBITED_MOLECULE',
    gazette_ref: 'MoHFW S.O. 332(E)',
    reason: 'Banned nationwide due to hemorrhagic stroke risk.',
    severity: 'CRITICAL',
    batch_pattern: 'ALL_BATCHES',
    issued_by: 'Ministry of Health & Family Welfare',
    issued_at: new Date(Date.now() - 120 * 86400000).toISOString()
  },
  {
    id: 'ban-3',
    drug_name: 'Azithral 500 (Counterfeit / NSQ Batch Alert)',
    generic_salt: 'Azithromycin (500mg)',
    ban_type: 'NSQ_SPURIOUS_BATCH',
    gazette_ref: 'KA-SDL Lab Alert #2026-NSQ-09',
    reason: 'Declared Not of Standard Quality (NSQ) / Spurious by State Drug Testing Laboratory.',
    severity: 'HIGH',
    batch_pattern: 'NSQ-AZ-2024-99',
    issued_by: 'Karnataka State Drug Testing Laboratory',
    issued_at: new Date(Date.now() - 2 * 86400000).toISOString()
  }
];

// 8. VERIFIED PICKUP REVIEWS
const seedReviews = [
  {
    id: 'rev-1',
    shop_id: 'shop-1',
    customer_id: '11111111-1111-4111-8111-111111111101',
    user_name: 'Aakash Mehta',
    rating: 5,
    comment: 'Reserved Augmentin and Dolo via Medishop Connect. Counter pickup took under 45 seconds with locked discount.',
    is_verified_pickup: true,
    created_at: '2 days ago'
  },
  {
    id: 'rev-2',
    shop_id: 'shop-3',
    customer_id: '11111111-1111-4111-8111-111111111101',
    user_name: 'Manoj Kumar',
    rating: 5,
    comment: 'Generic substitute match saved over ₹180 on monthly chronic prescription.',
    is_verified_pickup: true,
    created_at: '1 week ago'
  }
];

  return {
    users: seedUsers,
    medicines: seedMedicines,
    shops: seedShops,
    shopInventory: seedShopInventory,
    pickupHolds: seedPickupHolds,
    complianceLogs: seedComplianceLogs,
    bannedDrugs: seedBannedDrugs,
    reviews: seedReviews,
    chatSessions: [],
    chatMessages: [],
    doctorConsults: []
  };
}

// Hydrate persistent relational database state from backend/db/medishop_db.json
const dbState = loadDatabase(createInitialDatabaseSeed);
let users = dbState.users;
let medicines = dbState.medicines;
let shops = dbState.shops;
let shopInventory = dbState.shopInventory;
let pickupHolds = dbState.pickupHolds;
let complianceLogs = dbState.complianceLogs;
let bannedDrugs = dbState.bannedDrugs;
let reviews = dbState.reviews;
let chatSessions = dbState.chatSessions;
let chatMessages = dbState.chatMessages;
let doctorConsults = dbState.doctorConsults;

function persistDb() {
  saveDatabase({
    users,
    medicines,
    shops,
    shopInventory,
    pickupHolds,
    complianceLogs,
    bannedDrugs,
    reviews,
    chatSessions,
    chatMessages,
    doctorConsults
  });
}

// Automatically flush database changes to disk after any successful mutating API request
app.use((req, res, next) => {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    res.on('finish', () => {
      if (res.statusCode < 400) {
        persistDb();
      }
    });
  }
  next();
});

// ============================================================================
// UTILITY FUNCTIONS (PostGIS Haversine & Compliance Checks)
// ============================================================================

function calculateHaversineDistance(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function checkDrugOrBatchBan(medicineName, genericSalt, batchNo) {
  const nameLower = (medicineName || '').toLowerCase();
  const saltLower = (genericSalt || '').toLowerCase();
  const batchUpper = (batchNo || '').trim().toUpperCase();

  for (const ban of bannedDrugs) {
    const banNameLower = ban.drug_name.toLowerCase();
    const banSaltLower = ban.generic_salt.toLowerCase();
    const patternUpper = (ban.batch_pattern || 'ALL_BATCHES').toUpperCase();

    if (patternUpper !== 'ALL_BATCHES' && batchUpper && batchUpper === patternUpper) {
      return ban;
    }

    if (patternUpper === 'ALL_BATCHES') {
      const saltTokens = banSaltLower
        .split('+')
        .map(p => p.trim().split('(')[0].trim())
        .filter(t => t.length > 2);

      const nameMatches = Boolean(nameLower && (nameLower.includes(banNameLower) || banNameLower.includes(nameLower)));
      const saltMatches = Boolean(saltLower && saltTokens.length > 0 && saltTokens.every(t => saltLower.includes(t)));
      const keywordMatches =
        (banNameLower.includes('nimesulide') && (nameLower.includes('nimesulide') || saltLower.includes('nimesulide'))) ||
        (banNameLower.includes('ppa') && (nameLower.includes('ppa') || saltLower.includes('phenylpropanolamine')));

      if (nameMatches || saltMatches || keywordMatches) {
        return ban;
      }
    }
  }
  return null;
}

function evaluateInventoryRow(inv) {
  const med = medicines.find(m => m.id === inv.medicine_id);
  const banMatch = med ? checkDrugOrBatchBan(med.brand_name, med.generic_salt, inv.batch_no) : null;
  const todayStr = new Date().toISOString().split('T')[0];
  const isExpired = inv.expiry_date < todayStr;
  const daysUntilExpiry = Math.ceil((new Date(inv.expiry_date).getTime() - Date.now()) / (1000 * 3600 * 24));
  const isNearExpiry = !isExpired && daysUntilExpiry <= 60;

  let authenticityStatus = inv.authenticity_status || 'VERIFIED_AUTHENTIC';
  if (banMatch) {
    authenticityStatus = banMatch.ban_type === 'NSQ_SPURIOUS_BATCH' ? 'SUSPECT_NSQ' : 'PROHIBITED_SALE';
  } else if (med?.is_banned) {
    authenticityStatus = 'PROHIBITED_SALE';
  }

  return {
    authenticity_status: authenticityStatus,
    is_prohibited: authenticityStatus === 'PROHIBITED_SALE',
    is_suspect_nsq: authenticityStatus === 'SUSPECT_NSQ',
    is_authentic: authenticityStatus === 'VERIFIED_AUTHENTIC',
    is_expired: isExpired,
    is_near_expiry: isNearExpiry,
    days_until_expiry: daysUntilExpiry,
    is_sellable_to_customer: authenticityStatus === 'VERIFIED_AUTHENTIC' && !isExpired && !med?.is_banned && inv.stock_qty > 0,
    ban_reference: banMatch
  };
}

function findShopByOwner(ownerId) {
  return shops.find(s => s.owner_id === ownerId) || null;
}

function buildAuthResponse(user, res = null) {
  const ownedShop = user.role === 'shop_owner' ? findShopByOwner(user.id) : null;
  const token = signJwt({
    sub: user.id,
    role: user.role,
    full_name: user.full_name,
    phone: user.phone,
    shop_id: ownedShop?.id || null
  });

  if (res) {
    res.setHeader(
      'Set-Cookie',
      `medishop_token=${encodeURIComponent(token)}; Path=/; Max-Age=86400; SameSite=Lax`
    );
  }

  return {
    success: true,
    token,
    user,
    shop: ownedShop,
    redirectTo: getDefaultRedirectForRole(user.role)
  };
}

// Tenant middleware for shop_owner routes
function requireOwnedShop(req, res, next) {
  const ownedShop = findShopByOwner(req.user.sub);
  if (!ownedShop) {
    return res.status(404).json({
      success: false,
      error: 'No pharmacy profile found for this shop owner account.'
    });
  }
  req.ownedShop = ownedShop;
  next();
}

// ============================================================================
// 1. UNIFIED AUTHENTICATION & RBAC ROUTES
// ============================================================================

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ONLINE',
    system: 'Medishop Connect Multi-Tenant RBAC Engine',
    version: '3.0.0',
    roles: ['customer', 'shop_owner', 'admin'],
    geospatial_engine: 'PostgreSQL / PostGIS ST_DWithin Compatible',
    counts: {
      users: users.length,
      shops_total: shops.length,
      shops_verified: shops.filter(s => s.verification_status === 'verified').length,
      shops_pending: shops.filter(s => s.verification_status === 'pending').length,
      medicines: medicines.length,
      pickup_holds: pickupHolds.length,
      compliance_logs: complianceLogs.length
    }
  });
});

// Unified Signup across all 3 roles ('customer' | 'shop_owner' | 'admin')
app.post('/api/auth/register', (req, res) => {
  const {
    role = 'customer',
    full_name,
    phone,
    email = '',
    pincode = DEFAULT_CITY_CENTER.pincode,
    lat,
    lng,
    // Shop Owner KYC fields
    shop_name,
    address,
    city_zone = DEFAULT_CITY_CENTER.city_zone,
    drug_license_no,
    pharmacist_reg_no,
    license_doc_url = '',
    flat_store_discount = 12.00,
    is_24_7 = false,
    // Admin / Inspector fields
    badge_id,
    department
  } = req.body;

  if (!['customer', 'shop_owner', 'admin'].includes(role)) {
    return res.status(400).json({ error: "Invalid role. Allowed roles: 'customer', 'shop_owner', 'admin'." });
  }

  if (!full_name || !phone || phone.trim().length < 10) {
    return res.status(400).json({ error: 'Full name and a valid 10-digit phone number are required.' });
  }

  const cleanDigits = phone.replace(/\D/g, '').slice(-10);
  const existingUser = users.find(u => u.phone.replace(/\D/g, '').slice(-10) === cleanDigits);
  if (existingUser) {
    return res.status(400).json({ error: `Phone number '${phone}' is already registered. Please sign in instead.` });
  }

  if (role === 'shop_owner') {
    if (!shop_name || !address || !drug_license_no || !pharmacist_reg_no) {
      return res.status(400).json({
        error: 'Shop name, physical address, Form 20/21 Drug License No., and Registered Pharmacist Reg No. are mandatory.'
      });
    }
    const normalizedLicense = drug_license_no.trim().toUpperCase();
    if (shops.some(s => s.drug_license_no.toUpperCase() === normalizedLicense)) {
      return res.status(400).json({ error: `Drug License '${normalizedLicense}' is already registered.` });
    }
  }

  const parsedLat = Number.isFinite(parseFloat(lat)) ? parseFloat(lat) : DEFAULT_CITY_CENTER.lat;
  const parsedLng = Number.isFinite(parseFloat(lng)) ? parseFloat(lng) : DEFAULT_CITY_CENTER.lng;

  const userId = crypto.randomUUID();
  const newUser = {
    id: userId,
    full_name: full_name.trim(),
    phone: cleanDigits,
    email: email.trim() || `${cleanDigits}@medishop.in`,
    role,
    badge_id: role === 'admin' ? (badge_id?.trim().toUpperCase() || `FDA-INSP-${Math.floor(100 + Math.random() * 899)}`) : undefined,
    department: role === 'admin' ? (department?.trim() || 'State Drugs Control Department (FDA)') : undefined,
    pincode: pincode.trim(),
    lat: parseFloat(parsedLat.toFixed(6)),
    lng: parseFloat(parsedLng.toFixed(6)),
    created_at: new Date().toISOString()
  };

  users.unshift(newUser);

  if (role === 'shop_owner') {
    const shopLat = Number.isFinite(parseFloat(lat))
      ? parseFloat(parseFloat(lat).toFixed(6))
      : parseFloat((DEFAULT_CITY_CENTER.lat + (Math.random() - 0.5) * 0.025).toFixed(4));
    const shopLng = Number.isFinite(parseFloat(lng))
      ? parseFloat(parseFloat(lng).toFixed(6))
      : parseFloat((DEFAULT_CITY_CENTER.lng + (Math.random() - 0.5) * 0.025).toFixed(4));

    const newShop = {
      id: `shop-${Date.now()}`,
      owner_id: userId,
      shop_name: shop_name.trim(),
      address: address.trim(),
      pincode: pincode.trim(),
      city_zone,
      lat: shopLat,
      lng: shopLng,
      drug_license_no: drug_license_no.trim().toUpperCase(),
      pharmacist_reg_no: pharmacist_reg_no.trim().toUpperCase(),
      license_doc_url: license_doc_url.trim() || `/docs/licenses/${drug_license_no.trim().toLowerCase()}.pdf`,
      verification_status: 'pending', // MANDATORY VERIFICATION GATE
      is_open: true,
      is_24_7: Boolean(is_24_7),
      flat_store_discount: parseFloat(flat_store_discount) || 12.00,
      rating: 5.0,
      reviews_count: 0,
      created_at: new Date().toISOString()
    };
    shops.unshift(newShop);

    complianceLogs.unshift({
      id: `log-${Date.now()}`,
      shop_id: newShop.id,
      shop_name: newShop.shop_name,
      actor_user_id: userId,
      event_type: 'KYC_SUBMITTED',
      severity: 'INFO',
      details: {
        drug_license_no: newShop.drug_license_no,
        pharmacist_reg_no: newShop.pharmacist_reg_no,
        lat: shopLat,
        lng: shopLng
      },
      notes: 'New Pharmacy Partner registered; awaiting Drug Inspector approval.',
      created_at: new Date().toISOString()
    });
  }

  persistDb();
  return res.status(201).json(buildAuthResponse(newUser, res));
});

// Unified Login across all 3 roles
app.post('/api/auth/login', (req, res) => {
  const { user_id, identifier, role } = req.body;

  let matchedUser = null;

  if (user_id) {
    matchedUser = users.find(u => u.id === user_id);
  } else if (identifier) {
    const q = identifier.trim().toLowerCase();
    const digits = identifier.replace(/\D/g, '').slice(-10);

    matchedUser = users.find(u => {
      if (role && u.role !== role) return false;
      const phoneMatch = digits.length >= 6 && u.phone.replace(/\D/g, '').endsWith(digits);
      const emailMatch = (u.email || '').toLowerCase() === q;
      const badgeMatch = (u.badge_id || '').toLowerCase() === q;
      const ownedShop = u.role === 'shop_owner' ? findShopByOwner(u.id) : null;
      const licenseMatch = ownedShop && ownedShop.drug_license_no.toLowerCase() === q;
      return phoneMatch || emailMatch || badgeMatch || licenseMatch;
    });
  }

  if (!matchedUser) {
    return res.status(401).json({
      success: false,
      error: 'No account found matching those credentials. Please verify your phone/license/badge or register.'
    });
  }

  return res.json(buildAuthResponse(matchedUser, res));
});

app.post('/api/auth/logout', (req, res) => {
  res.setHeader('Set-Cookie', 'medishop_token=; Path=/; Max-Age=0; SameSite=Lax');
  res.json({ success: true });
});

// Demo quick-account directory (read-only metadata for login screen)
app.get('/api/auth/demo-accounts', (req, res) => {
  res.json({
    success: true,
    accounts: users.map(u => {
      const ownedShop = u.role === 'shop_owner' ? findShopByOwner(u.id) : null;
      return {
        id: u.id,
        full_name: u.full_name,
        phone: u.phone,
        role: u.role,
        badge_id: u.badge_id,
        shop_name: ownedShop?.shop_name,
        verification_status: ownedShop?.verification_status,
        drug_license_no: ownedShop?.drug_license_no
      };
    })
  });
});

// Current Session Profile
app.get('/api/auth/me', authenticateJwt, (req, res) => {
  const user = users.find(u => u.id === req.user.sub);
  if (!user) {
    return res.status(404).json({ success: false, error: 'User no longer exists.' });
  }
  const ownedShop = user.role === 'shop_owner' ? findShopByOwner(user.id) : null;
  res.json({
    success: true,
    user,
    shop: ownedShop,
    redirectTo: getDefaultRedirectForRole(user.role)
  });
});

// ============================================================================
// 2. (customer) PORTAL ROUTES — Verified Shops & Basket Cost Optimizer
// ============================================================================

// Search non-banned medicines + generic bioequivalents
app.get('/api/customer/medicines', authenticateJwt, requireRole('customer', 'admin'), (req, res) => {
  const query = (req.query.q || '').trim().toLowerCase();
  const category = (req.query.category || 'ALL').trim();
  const schedule = (req.query.schedule || 'ALL').trim();

  let results = medicines.filter(m => !m.is_banned && !checkDrugOrBatchBan(m.brand_name, m.generic_salt, null));

  if (category !== 'ALL') {
    results = results.filter(m => m.category.toLowerCase().includes(category.toLowerCase()));
  }
  if (schedule !== 'ALL') {
    results = results.filter(m => m.schedule_type.toLowerCase() === schedule.toLowerCase());
  }
  if (query) {
    results = results.filter(m =>
      m.brand_name.toLowerCase().includes(query) ||
      m.generic_salt.toLowerCase().includes(query) ||
      m.manufacturer.toLowerCase().includes(query) ||
      m.category.toLowerCase().includes(query)
    );
  }

  const enriched = results.map(m => {
    const substitutes = medicines.filter(other =>
      other.id !== m.id &&
      !other.is_banned &&
      other.generic_salt.toLowerCase() === m.generic_salt.toLowerCase()
    );
    return {
      ...m,
      substitutes: substitutes.map(s => ({
        id: s.id,
        brand_name: s.brand_name,
        manufacturer: s.manufacturer,
        mrp: s.mrp,
        savings_vs_brand: parseFloat(Math.max(0, m.mrp - s.mrp).toFixed(2)),
        savings_pct: Math.round(((m.mrp - s.mrp) / m.mrp) * 100)
      }))
    };
  });

  res.json({ success: true, count: enriched.length, medicines: enriched });
});

// PostGIS ST_DWithin radius search — STRICTLY VERIFIED & OPEN SHOPS ONLY
app.get('/api/customer/shops', authenticateJwt, requireRole('customer', 'admin'), (req, res) => {
  const userLat = parseFloat(req.query.lat) || DEFAULT_CITY_CENTER.lat;
  const userLng = parseFloat(req.query.lng) || DEFAULT_CITY_CENTER.lng;
  const radiusKm = parseFloat(req.query.radius) || 5.0;
  const is24x7Only = req.query.is_24_7 === 'true';

  // VERIFICATION GATE: Exclude 'pending' and 'suspended' shops
  let list = shops
    .filter(s => s.verification_status === 'verified' && s.is_open)
    .map(s => ({
      ...s,
      distance_km: parseFloat(calculateHaversineDistance(userLat, userLng, s.lat, s.lng).toFixed(2))
    }))
    .filter(s => s.distance_km <= radiusKm);

  if (is24x7Only) {
    list = list.filter(s => s.is_24_7);
  }

  list.sort((a, b) => a.distance_km - b.distance_km);

  res.json({
    success: true,
    radius_km: radiusKm,
    count: list.length,
    shops: list
  });
});

// Multi-item Basket Cost Optimizer (Ranking nearby VERIFIED shops)
app.post('/api/customer/basket/estimate', authenticateJwt, requireRole('customer', 'admin'), (req, res) => {
  const { user_lat = DEFAULT_CITY_CENTER.lat, user_lng = DEFAULT_CITY_CENTER.lng, radius_km = 5.0, items = [] } = req.body;

  if (!items || items.length === 0) {
    return res.status(400).json({ error: 'Basket items cannot be empty.' });
  }

  // Strictly verified & open shops within ST_DWithin radius
  const nearbyVerifiedShops = shops
    .filter(s => s.verification_status === 'verified' && s.is_open)
    .map(s => ({
      ...s,
      distance_km: parseFloat(calculateHaversineDistance(user_lat, user_lng, s.lat, s.lng).toFixed(2))
    }))
    .filter(s => s.distance_km <= radius_km);

  let requiresPrescription = false;
  items.forEach(reqItem => {
    const med = medicines.find(m => m.id === reqItem.id);
    if (med && ['H', 'H1', 'X'].includes(med.schedule_type)) {
      requiresPrescription = true;
    }
  });

  const shopRankings = nearbyVerifiedShops.map(store => {
    let itemsAvailableCount = 0;
    let totalMrp = 0;
    let totalNetPrice = 0;
    const itemFulfillments = [];

    items.forEach(reqItem => {
      const med = medicines.find(m => m.id === reqItem.id);
      if (!med) return;

      const qty = Math.max(1, parseInt(reqItem.qty, 10) || 1);
      const invRecord = shopInventory.find(i => i.shop_id === store.id && i.medicine_id === med.id);
      const evalMeta = invRecord ? evaluateInventoryRow(invRecord) : null;
      const stock = (invRecord && evalMeta?.is_sellable_to_customer) ? invRecord.stock_qty : 0;
      const inStock = stock >= qty;

      if (inStock) itemsAvailableCount++;

      const discountPct = (invRecord && invRecord.discount_percent !== null && invRecord.discount_percent !== undefined)
        ? invRecord.discount_percent
        : store.flat_store_discount;

      const itemMrp = med.mrp * qty;
      const itemNet = itemMrp * (1 - discountPct / 100);
      totalMrp += itemMrp;
      totalNetPrice += itemNet;

      // Suggest bioequivalent generic substitute if out of stock
      let suggestedSubstitute = null;
      if (!inStock) {
        const altMed = medicines.find(m => m.id !== med.id && !m.is_banned && m.generic_salt.toLowerCase() === med.generic_salt.toLowerCase());
        if (altMed) {
          const altInv = shopInventory.find(i => i.shop_id === store.id && i.medicine_id === altMed.id);
          const altMeta = altInv ? evaluateInventoryRow(altInv) : null;
          if (altInv && altMeta?.is_sellable_to_customer && altInv.stock_qty >= qty) {
            suggestedSubstitute = {
              substitute_id: altMed.id,
              brand_name: altMed.brand_name,
              manufacturer: altMed.manufacturer,
              mrp: altMed.mrp,
              discount_percent: altInv.discount_percent,
              available_stock: altInv.stock_qty,
              savings_diff: parseFloat(((med.mrp - altMed.mrp) * qty).toFixed(2))
            };
          }
        }
      }

      itemFulfillments.push({
        medicine_id: med.id,
        brand_name: med.brand_name,
        generic_salt: med.generic_salt,
        schedule_type: med.schedule_type,
        requested_qty: qty,
        available_stock: stock,
        in_stock: inStock,
        mrp: med.mrp,
        discount_percent: discountPct,
        unit_net_price: parseFloat((med.mrp * (1 - discountPct / 100)).toFixed(2)),
        total_net_price: parseFloat(itemNet.toFixed(2)),
        suggested_substitute: suggestedSubstitute
      });
    });

    const totalSavings = parseFloat((totalMrp - totalNetPrice).toFixed(2));
    return {
      shop_id: store.id,
      shop_name: store.shop_name,
      address: store.address,
      city_zone: store.city_zone,
      drug_license_no: store.drug_license_no,
      is_24_7: store.is_24_7,
      rating: store.rating,
      distance_km: store.distance_km,
      items_available_count: itemsAvailableCount,
      total_items_requested: items.length,
      is_fully_stocked: itemsAvailableCount === items.length,
      requires_prescription: requiresPrescription,
      total_mrp: parseFloat(totalMrp.toFixed(2)),
      total_net_price: parseFloat(totalNetPrice.toFixed(2)),
      total_savings: totalSavings,
      savings_percentage: totalMrp > 0 ? Math.round((totalSavings / totalMrp) * 100) : 0,
      item_fulfillments: itemFulfillments
    };
  });

  shopRankings.sort((a, b) => {
    if (a.is_fully_stocked !== b.is_fully_stocked) return a.is_fully_stocked ? -1 : 1;
    if (a.items_available_count !== b.items_available_count) return b.items_available_count - a.items_available_count;
    if (a.total_net_price !== b.total_net_price) return a.total_net_price - b.total_net_price;
    return a.distance_km - b.distance_km;
  });

  res.json({
    success: true,
    radius_km,
    requires_prescription: requiresPrescription,
    single_store_matches: shopRankings
  });
});

// Unified PostGIS Spatial Nearby Verified Shops Endpoint (GET & POST /api/shops/nearby)
function handleNearbyShopsQuery(req, res) {
  const source = req.method === 'GET' ? req.query : req.body;
  const userLat = parseFloat(source.user_lat) || DEFAULT_CITY_CENTER.lat;
  const userLng = parseFloat(source.user_lng) || DEFAULT_CITY_CENTER.lng;
  const radiusMeters = parseFloat(source.radius_meters) || 5000;
  const radiusKm = radiusMeters / 1000.0;

  let rawMedIds = source.medicine_ids || source['medicine_ids[]'] || [];
  if (typeof rawMedIds === 'string') {
    rawMedIds = rawMedIds.split(',').map(s => s.trim()).filter(Boolean);
  }
  const medicineIds = Array.isArray(rawMedIds) ? rawMedIds : [];

  const nearbyVerified = shops
    .filter(s => s.verification_status === 'verified' && s.is_open === true)
    .map(s => {
      const distKm = parseFloat(calculateHaversineDistance(userLat, userLng, s.lat, s.lng).toFixed(2));
      return { store: s, distance_km: distKm };
    })
    .filter(entry => entry.distance_km <= radiusKm)
    .map(({ store, distance_km }) => {
      let inStockCount = 0;
      let totalMrp = 0;
      let netBasketPrice = 0;
      const matchedItems = [];
      let requiresRx = false;

      medicineIds.forEach(medId => {
        const med = medicines.find(m => m.id === medId && !m.is_banned);
        if (!med) return;
        if (['H', 'H1', 'X'].includes(med.schedule_type)) requiresRx = true;

        const inv = shopInventory.find(i => i.shop_id === store.id && i.medicine_id === med.id);
        const evalMeta = inv ? evaluateInventoryRow(inv) : null;
        const inStock = Boolean(inv && evalMeta?.is_sellable_to_customer);

        if (inStock) inStockCount++;
        const discountPct = (inv && inv.discount_percent !== undefined) ? inv.discount_percent : store.flat_store_discount;
        const sellingPrice = parseFloat((med.mrp * (1 - discountPct / 100)).toFixed(2));
        totalMrp += med.mrp;
        netBasketPrice += sellingPrice;

        matchedItems.push({
          medicine_id: med.id,
          brand_name: med.brand_name,
          schedule_type: med.schedule_type,
          mrp: med.mrp,
          selling_price: sellingPrice,
          discount_percent: discountPct,
          in_stock: inStock,
          stock_qty: inStock ? inv.stock_qty : 0
        });
      });

      const totalDiscountPercent = medicineIds.length > 0 && totalMrp > 0
        ? parseFloat((((totalMrp - netBasketPrice) / totalMrp) * 100).toFixed(1))
        : store.flat_store_discount;

      return {
        shop_id: store.id,
        shop_name: store.shop_name,
        address: store.address,
        city_zone: store.city_zone,
        drug_license_no: store.drug_license_no,
        lat: store.lat,
        lng: store.lng,
        distance_km,
        rating: store.rating,
        reviews_count: store.reviews_count,
        is_24_7: store.is_24_7,
        net_basket_price: parseFloat(netBasketPrice.toFixed(2)),
        total_mrp: parseFloat(totalMrp.toFixed(2)),
        total_discount_percent: totalDiscountPercent,
        in_stock_count: inStockCount,
        requested_count: medicineIds.length,
        is_fully_stocked: medicineIds.length === 0 ? true : inStockCount === medicineIds.length,
        requires_prescription: requiresRx,
        items: matchedItems
      };
    });

  nearbyVerified.sort((a, b) => {
    if (a.requested_count > 0) {
      if (a.in_stock_count !== b.in_stock_count) return b.in_stock_count - a.in_stock_count;
      if (a.net_basket_price !== b.net_basket_price) return a.net_basket_price - b.net_basket_price;
    }
    return a.distance_km - b.distance_km;
  });

  res.json({
    success: true,
    user_location: { lat: userLat, lng: userLng },
    radius_meters: radiusMeters,
    count: nearbyVerified.length,
    shops: nearbyVerified
  });
}

app.get('/api/shops/nearby', authenticateJwt, requireRole('customer', 'admin'), handleNearbyShopsQuery);
app.post('/api/shops/nearby', authenticateJwt, requireRole('customer', 'admin'), handleNearbyShopsQuery);

// Customer Prescription OCR Parser
app.post('/api/customer/prescription-ocr', authenticateJwt, requireRole('customer', 'admin'), upload.single('prescription_image'), (req, res) => {
  const { sample_id = 'bronchitis' } = req.body;

  let extractedItems = [];
  let doctorName = 'Dr. Arvind Rao, MD (Reg: KA-MED-49110)';

  if (sample_id === 'cardiac_chronic') {
    doctorName = 'Dr. S. Kulkarni, DM Cardiology (Reg: KA-MED-51092)';
    extractedItems = [
      { detected_text: 'Tab. Telma 40mg 1-0-0', matched_med_id: 'med-12', qty: 1 },
      { detected_text: 'Tab. Glycomet-GP 1 1-0-1', matched_med_id: 'med-11', qty: 2 }
    ];
  } else if (sample_id === 'schedule_h1_sample') {
    doctorName = 'Dr.Meenakshi Iyer, MD (Reg: KA-MED-68201)';
    extractedItems = [
      { detected_text: 'Tab. Azithral 500mg OD x 5 days', matched_med_id: 'med-7', qty: 1 },
      { detected_text: 'Tab. Dolo 650mg SOS fever', matched_med_id: 'med-3', qty: 2 }
    ];
  } else {
    extractedItems = [
      { detected_text: 'Tab. Augmentin 625 Duo BD x 5 days', matched_med_id: 'med-1', qty: 1 },
      { detected_text: 'Cap. Pan-D 1 tab before breakfast', matched_med_id: 'med-5', qty: 1 },
      { detected_text: 'Tab. Dolo 650mg SOS', matched_med_id: 'med-3', qty: 2 }
    ];
  }

  const enriched = extractedItems.map(item => {
    const med = medicines.find(m => m.id === item.matched_med_id);
    return {
      detected_line: item.detected_text,
      recommended_qty: item.qty,
      medicine_details: med
    };
  }).filter(x => x.medicine_details);

  res.json({
    success: true,
    doctor_name: doctorName,
    prescription_url: req.file ? `/uploads/${req.file.filename}` : `/uploads/rx-${sample_id}-${Date.now()}.pdf`,
    has_restricted_schedule: enriched.some(i => ['H', 'H1', 'X'].includes(i.medicine_details.schedule_type)),
    extracted_items: enriched
  });
});

// Create 1-Hour Pickup Hold (Requires Prescription if basket has H/H1/X)
app.post('/api/customer/holds', authenticateJwt, requireRole('customer'), upload.single('prescription_file'), (req, res) => {
  let { shop_id, items, prescription_url = '' } = req.body;
  if (typeof items === 'string') {
    try { items = JSON.parse(items); } catch { items = []; }
  }

  if (!shop_id || !items || items.length === 0) {
    return res.status(400).json({ error: 'Shop ID and basket items are required.' });
  }

  const store = shops.find(s => s.id === shop_id);
  if (!store || store.verification_status !== 'verified') {
    return res.status(403).json({ error: 'Pickup holds can only be placed at Drug Inspector verified pharmacies.' });
  }

  let totalMrp = 0;
  let totalNet = 0;
  let hasRestricted = false;

  const holdItems = items.map(reqItem => {
    const med = medicines.find(m => m.id === reqItem.id);
    if (!med) return null;
    if (['H', 'H1', 'X'].includes(med.schedule_type)) {
      hasRestricted = true;
    }
    const qty = Math.max(1, parseInt(reqItem.qty, 10) || 1);
    const inv = shopInventory.find(i => i.shop_id === store.id && i.medicine_id === med.id);
    const discountPct = inv ? inv.discount_percent : store.flat_store_discount;
    const unitNet = parseFloat((med.mrp * (1 - discountPct / 100)).toFixed(2));
    totalMrp += med.mrp * qty;
    totalNet += unitNet * qty;

    return {
      medicine_id: med.id,
      brand_name: med.brand_name,
      qty,
      mrp: med.mrp,
      discount_percent: discountPct,
      selling_price: unitNet,
      schedule_type: med.schedule_type
    };
  }).filter(Boolean);

  const finalRxUrl = req.file ? `/uploads/${req.file.filename}` : prescription_url.trim();

  if (hasRestricted && !finalRxUrl) {
    return res.status(400).json({
      error: 'Prescription upload is mandatory because your basket contains Schedule H / H1 restricted medicine(s).'
    });
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + 60 * 60 * 1000);
  const newHold = {
    id: `hold-${Date.now()}`,
    hold_code: `HLD-${Math.floor(100000 + Math.random() * 899999)}`,
    customer_id: req.user.sub,
    customer_name: req.user.full_name,
    customer_phone: req.user.phone,
    shop_id: store.id,
    shop_name: store.shop_name,
    shop_address: store.address,
    items: holdItems,
    prescription_url: finalRxUrl || null,
    has_restricted_schedule: hasRestricted,
    status: 'pending',
    total_mrp: parseFloat(totalMrp.toFixed(2)),
    total_net_price: parseFloat(totalNet.toFixed(2)),
    total_savings: parseFloat((totalMrp - totalNet).toFixed(2)),
    created_at: now.toISOString(),
    expires_at: expiresAt.toISOString()
  };

  pickupHolds.unshift(newHold);

  res.status(201).json({
    success: true,
    message: '1-Hour Pickup Hold submitted! Waiting for pharmacy confirmation.',
    hold: newHold
  });
});

// Get Customer's Own Holds
app.get('/api/customer/holds', authenticateJwt, requireRole('customer'), (req, res) => {
  const myHolds = pickupHolds.filter(h => h.customer_id === req.user.sub);
  res.json({ success: true, count: myHolds.length, holds: myHolds });
});

// Post-visit shop review & rating
app.get('/api/customer/reviews/:shopId', authenticateJwt, requireRole('customer', 'admin', 'shop_owner'), (req, res) => {
  const list = reviews.filter(r => r.shop_id === req.params.shopId);
  res.json({ success: true, count: list.length, reviews: list });
});

app.post('/api/customer/reviews', authenticateJwt, requireRole('customer'), (req, res) => {
  const { shop_id, rating = 5, comment } = req.body;
  if (!shop_id || !comment?.trim()) {
    return res.status(400).json({ error: 'Shop ID and review comment are required.' });
  }
  const store = shops.find(s => s.id === shop_id);
  if (!store) return res.status(404).json({ error: 'Shop not found.' });

  const hasCompletedHold = pickupHolds.some(h => h.shop_id === shop_id && h.customer_id === req.user.sub && h.status === 'completed');

  const newReview = {
    id: `rev-${Date.now()}`,
    shop_id,
    customer_id: req.user.sub,
    user_name: req.user.full_name,
    rating: Math.min(5, Math.max(1, parseInt(rating, 10) || 5)),
    comment: comment.trim(),
    is_verified_pickup: hasCompletedHold,
    created_at: 'Just now'
  };

  reviews.unshift(newReview);
  const storeReviews = reviews.filter(r => r.shop_id === shop_id);
  store.rating = parseFloat((storeReviews.reduce((s, r) => s + r.rating, 0) / storeReviews.length).toFixed(1));
  store.reviews_count = storeReviews.length;

  res.status(201).json({ success: true, review: newReview });
});

// ============================================================================
// 3. (partner) MEDICAL SHOP OWNER ROUTES — Strict Tenant Isolation
// ============================================================================

function buildPartnerInsights(shop) {
  const storeRows = shopInventory
    .filter(i => i.shop_id === shop.id)
    .map(i => {
      const med = medicines.find(m => m.id === i.medicine_id);
      return { ...i, ...evaluateInventoryRow(i), medicine: med };
    });

  // 1. 3-Month (<= 90 days) Expiry Alerts grouped month-by-month
  const expiringBatches = storeRows
    .filter(r => !r.is_expired && r.is_authentic && r.days_until_expiry <= 90)
    .sort((a, b) => a.days_until_expiry - b.days_until_expiry)
    .map(r => {
      let expiryBucket = 'month_3';
      let expiryWindowLabel = 'Month 3 (61–90 days)';
      let urgency = 'LOW';
      if (r.days_until_expiry <= 30) {
        expiryBucket = 'month_1';
        expiryWindowLabel = 'Month 1 (<= 30 days)';
        urgency = 'CRITICAL';
      } else if (r.days_until_expiry <= 60) {
        expiryBucket = 'month_2';
        expiryWindowLabel = 'Month 2 (31–60 days)';
        urgency = 'HIGH';
      }

      const expDateObj = new Date(r.expiry_date);
      const monthYear = Number.isNaN(expDateObj.getTime())
        ? r.expiry_date
        : expDateObj.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });

      return {
        id: r.id,
        medicine_id: r.medicine_id,
        medicine_name: r.medicine?.brand_name || 'Unknown Medicine',
        generic_salt: r.medicine?.generic_salt || '',
        batch_no: r.batch_no,
        expiry_date: r.expiry_date,
        expiry_month_year: monthYear,
        days_until_expiry: r.days_until_expiry,
        expiry_bucket: expiryBucket,
        expiry_window_label: expiryWindowLabel,
        urgency,
        stock_qty: r.stock_qty,
        mrp: r.medicine?.mrp || r.selling_price,
        selling_price: r.selling_price,
        discount_percent: r.discount_percent,
        at_risk_value: parseFloat((r.stock_qty * (r.selling_price || 0)).toFixed(2))
      };
    });

  const expiryAlerts = {
    total_count: expiringBatches.length,
    month_1_count: expiringBatches.filter(b => b.expiry_bucket === 'month_1').length,
    month_2_count: expiringBatches.filter(b => b.expiry_bucket === 'month_2').length,
    month_3_count: expiringBatches.filter(b => b.expiry_bucket === 'month_3').length,
    expired_count: storeRows.filter(r => r.is_expired).length,
    total_at_risk_value: parseFloat(
      expiringBatches.reduce((sum, b) => sum + b.at_risk_value, 0).toFixed(2)
    ),
    batches: expiringBatches
  };

  // 2. AI Out-of-Stock & High-Demand Restock Recommendations
  const holdDemandByMedId = {};
  const shopHoldDemandByMedId = {};
  pickupHolds.forEach(hold => {
    (hold.items || []).forEach(it => {
      const mId = it.medicine_id || it.id;
      if (!mId) return;
      holdDemandByMedId[mId] = (holdDemandByMedId[mId] || 0) + (it.qty || 1);
      if (hold.shop_id === shop.id) {
        shopHoldDemandByMedId[mId] = (shopHoldDemandByMedId[mId] || 0) + (it.qty || 1);
      }
    });
  });

  const highPriorityCategories = new Set(['OTC', 'Analgesic', 'Antibiotic', 'Gastrointestinal', 'Cardiovascular']);
  const recommendations = [];

  medicines
    .filter(m => !m.is_banned && !checkDrugOrBatchBan(m.brand_name, m.generic_salt, null))
    .forEach(med => {
      const medRows = storeRows.filter(r => r.medicine_id === med.id && r.is_authentic);
      const sellableQty = medRows
        .filter(r => !r.is_expired)
        .reduce((sum, r) => sum + (parseInt(r.stock_qty, 10) || 0), 0);
      const hasInventoryRow = medRows.length > 0;
      const networkDemand = holdDemandByMedId[med.id] || 0;
      const localHoldDemand = shopHoldDemandByMedId[med.id] || 0;

      if (hasInventoryRow && sellableQty === 0) {
        const reorderQty = med.category === 'OTC' || med.category === 'Analgesic' ? 60 : 40;
        recommendations.push({
          medicine_id: med.id,
          brand_name: med.brand_name,
          generic_salt: med.generic_salt,
          category: med.category,
          schedule_type: med.schedule_type,
          pack_size: med.pack_size,
          mrp: med.mrp,
          current_stock_qty: 0,
          status_tag: 'OUT_OF_STOCK',
          priority: 'CRITICAL',
          priority_rank: 1,
          demand_score: 100 + localHoldDemand * 20 + networkDemand * 5,
          recommended_reorder_qty: reorderQty,
          estimated_wholesale_cost: parseFloat((med.mrp * 0.74 * reorderQty).toFixed(2)),
          estimated_retail_revenue: parseFloat((med.mrp * (1 - (shop.flat_store_discount || 15) / 100) * reorderQty).toFixed(2)),
          ai_suggestion: `Stock depleted (0 units sellable). Reorder ${reorderQty} packs immediately so customers comparing "${med.brand_name}" on the nearby map don't divert to competing pharmacies.`
        });
      } else if (hasInventoryRow && sellableQty > 0 && sellableQty <= 15) {
        const reorderQty = 35;
        recommendations.push({
          medicine_id: med.id,
          brand_name: med.brand_name,
          generic_salt: med.generic_salt,
          category: med.category,
          schedule_type: med.schedule_type,
          pack_size: med.pack_size,
          mrp: med.mrp,
          current_stock_qty: sellableQty,
          status_tag: 'LOW_STOCK',
          priority: 'HIGH',
          priority_rank: 2,
          demand_score: 75 + localHoldDemand * 15 + networkDemand * 5,
          recommended_reorder_qty: reorderQty,
          estimated_wholesale_cost: parseFloat((med.mrp * 0.74 * reorderQty).toFixed(2)),
          estimated_retail_revenue: parseFloat((med.mrp * (1 - (shop.flat_store_discount || 15) / 100) * reorderQty).toFixed(2)),
          ai_suggestion: `Running low (${sellableQty} units remaining). Top up by ${reorderQty} packs to maintain 100% single-store basket fulfillment.`
        });
      } else if (!hasInventoryRow) {
        const isFastMover = networkDemand > 0 || highPriorityCategories.has(med.category);
        const reorderQty = med.schedule_type === 'OTC' ? 40 : 25;
        const genericAlts = medicines.filter(
          o => o.id !== med.id && !o.is_banned && o.generic_salt.toLowerCase() === med.generic_salt.toLowerCase()
        );
        const cheaperAltNote = genericAlts.length > 0 && med.mrp <= Math.min(...genericAlts.map(a => a.mrp))
          ? ` High-savings generic bioequivalent for ${genericAlts[0].brand_name}.`
          : '';

        recommendations.push({
          medicine_id: med.id,
          brand_name: med.brand_name,
          generic_salt: med.generic_salt,
          category: med.category,
          schedule_type: med.schedule_type,
          pack_size: med.pack_size,
          mrp: med.mrp,
          current_stock_qty: 0,
          status_tag: 'NOT_IN_STORE',
          priority: isFastMover ? 'HIGH' : 'MEDIUM',
          priority_rank: isFastMover ? 2 : 3,
          demand_score: (isFastMover ? 60 : 30) + networkDemand * 10,
          recommended_reorder_qty: reorderQty,
          estimated_wholesale_cost: parseFloat((med.mrp * 0.74 * reorderQty).toFixed(2)),
          estimated_retail_revenue: parseFloat((med.mrp * (1 - (shop.flat_store_discount || 15) / 100) * reorderQty).toFixed(2)),
          ai_suggestion: `${networkDemand > 0 ? `Requested ${networkDemand}x in nearby customer holds.` : `Popular ${med.category} formulation missing from your store.`} Stock ${reorderQty} packs${cheaperAltNote}`
        });
      }
    });

  recommendations.sort((a, b) => a.priority_rank - b.priority_rank || b.demand_score - a.demand_score);

  const outOfStockCount = recommendations.filter(r => r.status_tag === 'OUT_OF_STOCK').length;
  const lowStockCount = recommendations.filter(r => r.status_tag === 'LOW_STOCK').length;
  const missingCatalogCount = recommendations.filter(r => r.status_tag === 'NOT_IN_STORE').length;

  const summaryParts = [];
  if (outOfStockCount > 0) summaryParts.push(`${outOfStockCount} depleted SKU(s) at 0 stock`);
  if (lowStockCount > 0) summaryParts.push(`${lowStockCount} low-stock batch(es) <=15 units`);
  if (missingCatalogCount > 0) summaryParts.push(`${missingCatalogCount} high-demand catalog medicine(s) not stocked`);
  if (expiryAlerts.total_count > 0) {
    summaryParts.push(`${expiryAlerts.total_count} batch(es) expiring within 3 months (₹${expiryAlerts.total_at_risk_value} at risk)`);
  }

  return {
    expiry_alerts: expiryAlerts,
    ai_restock_recommendations: recommendations,
    ai_executive_summary:
      summaryParts.length > 0
        ? `AI Inventory Pulse for ${shop.shop_name}: ${summaryParts.join(' • ')}.`
        : `${shop.shop_name} has healthy inventory coverage and zero near-expiry alerts over the next 3 months.`,
    restock_stats: {
      out_of_stock_count: outOfStockCount,
      low_stock_count: lowStockCount,
      missing_catalog_count: missingCatalogCount,
      total_recommendations: recommendations.length
    }
  };
}

// Get Owned Shop Profile, KYC Status, 3-Month Expiry Alerts, AI Restock Insights & Logs
app.get('/api/partner/shop', authenticateJwt, requireRole('shop_owner'), requireOwnedShop, (req, res) => {
  const shop = req.ownedShop;
  const invRows = shopInventory.filter(i => i.shop_id === shop.id).map(i => ({ ...i, ...evaluateInventoryRow(i) }));
  const holds = pickupHolds.filter(h => h.shop_id === shop.id);
  const logs = complianceLogs.filter(l => l.shop_id === shop.id);
  const insights = buildPartnerInsights(shop);

  res.json({
    success: true,
    shop,
    stats: {
      total_sku_count: invRows.length,
      total_stock_units: invRows.reduce((s, r) => s + r.stock_qty, 0),
      near_expiry_count: invRows.filter(r => r.is_near_expiry).length,
      expiring_3_months_count: insights.expiry_alerts.total_count,
      out_of_stock_count: insights.restock_stats.out_of_stock_count + insights.restock_stats.missing_catalog_count,
      expired_count: invRows.filter(r => r.is_expired).length,
      flagged_count: invRows.filter(r => !r.is_authentic).length,
      pending_holds_count: holds.filter(h => h.status === 'pending').length
    },
    expiry_alerts: insights.expiry_alerts,
    ai_restock_recommendations: insights.ai_restock_recommendations,
    ai_executive_summary: insights.ai_executive_summary,
    restock_stats: insights.restock_stats,
    compliance_logs: logs
  });
});

// Dedicated Partner AI Restock & 3-Month Expiry Insights endpoint
app.get('/api/partner/ai-insights', authenticateJwt, requireRole('shop_owner'), requireOwnedShop, (req, res) => {
  const insights = buildPartnerInsights(req.ownedShop);
  res.json({
    success: true,
    shop_id: req.ownedShop.id,
    shop_name: req.ownedShop.shop_name,
    ...insights
  });
});

// Update Shop KYC / License / Open Status / Live Coordinates
app.put('/api/partner/kyc', authenticateJwt, requireRole('shop_owner'), requireOwnedShop, (req, res) => {
  const shop = req.ownedShop;
  const { drug_license_no, pharmacist_reg_no, license_doc_url, is_open, flat_store_discount, is_24_7, lat, lng } = req.body;

  if (drug_license_no) shop.drug_license_no = drug_license_no.trim().toUpperCase();
  if (pharmacist_reg_no) shop.pharmacist_reg_no = pharmacist_reg_no.trim().toUpperCase();
  if (license_doc_url !== undefined) shop.license_doc_url = license_doc_url.trim();
  if (is_open !== undefined) shop.is_open = Boolean(is_open);
  if (is_24_7 !== undefined) shop.is_24_7 = Boolean(is_24_7);
  if (flat_store_discount !== undefined) shop.flat_store_discount = Math.min(50, Math.max(0, parseFloat(flat_store_discount) || 0));
  if (Number.isFinite(parseFloat(lat))) shop.lat = parseFloat(parseFloat(lat).toFixed(6));
  if (Number.isFinite(parseFloat(lng))) shop.lng = parseFloat(parseFloat(lng).toFixed(6));

  res.json({ success: true, message: 'Pharmacy regulatory & KYC profile updated.', shop });
});

// Master medicines list for partner inventory selector
app.get('/api/partner/medicines-catalog', authenticateJwt, requireRole('shop_owner'), (req, res) => {
  res.json({ success: true, medicines });
});

// SELECT inventory strictly belonging to req.ownedShop.id
app.get('/api/partner/inventory', authenticateJwt, requireRole('shop_owner'), requireOwnedShop, (req, res) => {
  const rows = shopInventory
    .filter(inv => inv.shop_id === req.ownedShop.id)
    .map(inv => {
      const med = medicines.find(m => m.id === inv.medicine_id);
      return {
        ...inv,
        ...evaluateInventoryRow(inv),
        medicine: med
      };
    });

  rows.sort((a, b) => a.days_until_expiry - b.days_until_expiry);
  res.json({ success: true, count: rows.length, inventory: rows });
});

// INSERT new batch strictly scoped to req.ownedShop.id
app.post('/api/partner/inventory', authenticateJwt, requireRole('shop_owner'), requireOwnedShop, (req, res) => {
  const shop = req.ownedShop;
  const { medicine_id, brand_name, generic_salt, schedule_type = 'H', mrp, stock_qty, discount_percent, batch_no, expiry_date } = req.body;

  if (!batch_no || !expiry_date || stock_qty === undefined) {
    return res.status(400).json({ error: 'Batch number, expiry date, and stock quantity are required.' });
  }

  let med = medicines.find(m => m.id === medicine_id);
  if (!med && brand_name) {
    med = {
      id: `med-${Date.now()}`,
      brand_name: brand_name.trim(),
      generic_salt: generic_salt?.trim() || 'Generic Composition',
      manufacturer: 'Registered Pharma Manufacturer',
      mrp: parseFloat(mrp) || 100.00,
      schedule_type: ['OTC', 'H', 'H1', 'X'].includes(schedule_type) ? schedule_type : 'H',
      pack_size: '10 Tablets',
      category: 'Prescription',
      is_banned: false
    };
    medicines.push(med);
  }

  if (!med) {
    return res.status(400).json({ error: 'Select an existing medicine or enter brand name.' });
  }

  const disc = discount_percent !== undefined ? parseFloat(discount_percent) : shop.flat_store_discount;
  const sellingPrice = parseFloat((med.mrp * (1 - disc / 100)).toFixed(2));
  const banMatch = checkDrugOrBatchBan(med.brand_name, med.generic_salt, batch_no);
  const authStatus = banMatch
    ? (banMatch.ban_type === 'NSQ_SPURIOUS_BATCH' ? 'SUSPECT_NSQ' : 'PROHIBITED_SALE')
    : 'VERIFIED_AUTHENTIC';

  const newRow = {
    id: `inv-${Date.now()}`,
    shop_id: shop.id,
    medicine_id: med.id,
    selling_price: sellingPrice,
    discount_percent: disc,
    stock_qty: Math.max(0, parseInt(stock_qty, 10) || 0),
    batch_no: batch_no.trim().toUpperCase(),
    expiry_date,
    authenticity_status: authStatus,
    wholesaler_dl: 'KA-WH-VERIFIED-01'
  };

  shopInventory.unshift(newRow);

  if (banMatch) {
    complianceLogs.unshift({
      id: `log-${Date.now()}`,
      shop_id: shop.id,
      shop_name: shop.shop_name,
      actor_user_id: req.user.sub,
      event_type: 'PROHIBITED_DRUG_FLAG',
      severity: 'CRITICAL',
      details: { medicine: med.brand_name, batch_no: newRow.batch_no, gazette: banMatch.gazette_ref },
      notes: `Shop attempted to stock banned/NSQ batch: ${banMatch.reason}`,
      created_at: new Date().toISOString()
    });
  }

  res.status(201).json({
    success: true,
    item: { ...newRow, ...evaluateInventoryRow(newRow), medicine: med },
    warning: banMatch ? `FDA Warning: ${banMatch.reason}` : null
  });
});

// UPDATE inventory row — enforces shop_id === req.ownedShop.id
app.put('/api/partner/inventory/:itemId', authenticateJwt, requireRole('shop_owner'), requireOwnedShop, (req, res) => {
  const row = shopInventory.find(i => i.id === req.params.itemId);
  if (!row) return res.status(404).json({ error: 'Inventory item not found.' });

  if (row.shop_id !== req.ownedShop.id) {
    return res.status(403).json({
      error: 'Tenant Isolation Violation: You cannot modify inventory belonging to another pharmacy.'
    });
  }

  const { stock_qty, discount_percent, batch_no, expiry_date } = req.body;
  const med = medicines.find(m => m.id === row.medicine_id);

  if (stock_qty !== undefined) row.stock_qty = Math.max(0, parseInt(stock_qty, 10) || 0);
  if (discount_percent !== undefined) {
    row.discount_percent = Math.min(80, Math.max(0, parseFloat(discount_percent) || 0));
    if (med) row.selling_price = parseFloat((med.mrp * (1 - row.discount_percent / 100)).toFixed(2));
  }
  if (batch_no) row.batch_no = batch_no.trim().toUpperCase();
  if (expiry_date) row.expiry_date = expiry_date;

  res.json({ success: true, item: { ...row, ...evaluateInventoryRow(row), medicine: med } });
});

// Apply bulk clearance discount to all near-expiry non-expired batches of owned shop
app.post('/api/partner/inventory/near-expiry-discount', authenticateJwt, requireRole('shop_owner'), requireOwnedShop, (req, res) => {
  const shop = req.ownedShop;
  const discountPct = Math.min(80, Math.max(0, parseFloat(req.body?.discount_percent)));
  const maxDays = Math.min(180, Math.max(1, parseInt(req.body?.days_threshold, 10) || 60));

  if (!Number.isFinite(discountPct)) {
    return res.status(400).json({ error: 'Valid discount_percent (0-80) is required.' });
  }

  let updatedCount = 0;
  const updatedItems = [];

  shopInventory
    .filter(i => i.shop_id === shop.id)
    .forEach(row => {
      const evalMeta = evaluateInventoryRow(row);
      if (!evalMeta.is_expired && evalMeta.is_authentic && evalMeta.days_until_expiry <= maxDays) {
        const med = medicines.find(m => m.id === row.medicine_id);
        row.discount_percent = parseFloat(discountPct.toFixed(1));
        if (med) {
          row.selling_price = parseFloat((med.mrp * (1 - row.discount_percent / 100)).toFixed(2));
        }
        updatedCount++;
        updatedItems.push({ ...row, ...evaluateInventoryRow(row), medicine: med });
      }
    });

  return res.json({
    success: true,
    updated_count: updatedCount,
    discount_percent: parseFloat(discountPct.toFixed(1)),
    message:
      updatedCount > 0
        ? `Applied ${discountPct}% clearance discount to ${updatedCount} near-expiry batch(es).`
        : `No non-expired batches within ${maxDays} days found to discount.`,
    items: updatedItems
  });
});

// DELETE inventory row — enforces shop_id === req.ownedShop.id
app.delete('/api/partner/inventory/:itemId', authenticateJwt, requireRole('shop_owner'), requireOwnedShop, (req, res) => {
  const idx = shopInventory.findIndex(i => i.id === req.params.itemId);
  if (idx === -1) return res.status(404).json({ error: 'Inventory item not found.' });

  if (shopInventory[idx].shop_id !== req.ownedShop.id) {
    return res.status(403).json({
      error: 'Tenant Isolation Violation: You cannot delete inventory belonging to another pharmacy.'
    });
  }

  shopInventory.splice(idx, 1);
  res.json({ success: true, message: 'Batch removed from shop inventory.' });
});

// Bulk CSV Upload scoped strictly to owned shop
app.post('/api/partner/inventory/upload-csv', authenticateJwt, requireRole('shop_owner'), requireOwnedShop, upload.single('csv_file'), (req, res) => {
  const shop = req.ownedShop;
  const { sample_format = 'marg_erp' } = req.body;

  const sampleRows = [
    { med_id: 'med-1', batch: 'MG-2026-X1', expiry: getDateOffsetDays(360), discount: 15, qty: 40 },
    { med_id: 'med-3', batch: 'MG-2026-X2', expiry: getDateOffsetDays(420), discount: 18, qty: 90 },
    { med_id: 'med-5', batch: 'MG-2026-X3', expiry: getDateOffsetDays(45), discount: 30, qty: 25 }
  ];

  let added = 0;
  let updated = 0;
  sampleRows.forEach(r => {
    const med = medicines.find(m => m.id === r.med_id);
    if (!med) return;
    const existing = shopInventory.find(i => i.shop_id === shop.id && i.medicine_id === med.id);
    if (existing) {
      existing.stock_qty += r.qty;
      existing.batch_no = r.batch;
      existing.expiry_date = r.expiry;
      existing.discount_percent = r.discount;
      existing.selling_price = parseFloat((med.mrp * (1 - r.discount / 100)).toFixed(2));
      updated++;
    } else {
      shopInventory.unshift({
        id: `inv-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        shop_id: shop.id,
        medicine_id: med.id,
        selling_price: parseFloat((med.mrp * (1 - r.discount / 100)).toFixed(2)),
        discount_percent: r.discount,
        stock_qty: r.qty,
        batch_no: r.batch,
        expiry_date: r.expiry,
        authenticity_status: 'VERIFIED_AUTHENTIC',
        wholesaler_dl: 'KA-WH-ERP-SYNC'
      });
      added++;
    }
  });

  res.json({
    success: true,
    message: `Synced ${sampleRows.length} rows via ${sample_format.toUpperCase()} for ${shop.shop_name}.`,
    added,
    updated
  });
});

// Wholesaler Purchase Bill OCR Parser & Direct Commit for owned shop
app.post('/api/partner/invoice/ocr', authenticateJwt, requireRole('shop_owner'), requireOwnedShop, upload.single('invoice_file'), (req, res) => {
  const { sample_id = 'wholesaler_gsk' } = req.body;
  let distributor = 'Vardhman Pharma Distributors Pvt. Ltd.';
  let invoiceNo = `INV-GSK-${Math.floor(10000 + Math.random() * 89999)}`;
  let items = [
    { medicine_name: 'Augmentin 625 Duo', matched_med_id: 'med-1', generic_salt: 'Amoxicillin (500mg) + Clavulanic Acid (125mg)', batch_no: 'AG-2026-M5', expiry_date: getDateOffsetDays(380), mrp: 204.50, purchase_rate: 162.00, quantity_received: 50, discount_for_customer: 15.00 },
    { medicine_name: 'Pan-D Capsule', matched_med_id: 'med-5', generic_salt: 'Pantoprazole (40mg) + Domperidone (30mg)', batch_no: 'PD-2026-N7', expiry_date: getDateOffsetDays(320), mrp: 199.00, purchase_rate: 152.00, quantity_received: 40, discount_for_customer: 15.00 },
    { medicine_name: 'Dolo 650', matched_med_id: 'med-3', generic_salt: 'Paracetamol (650mg)', batch_no: 'DL-2026-K1', expiry_date: getDateOffsetDays(460), mrp: 34.50, purchase_rate: 26.20, quantity_received: 100, discount_for_customer: 16.00 }
  ];

  if (sample_id === 'sunpharma_invoice') {
    distributor = 'Sun Healthcare Stockists & Logistics';
    invoiceNo = 'INV-SUN-49102';
    items = [
      { medicine_name: 'Pantocid DSR', matched_med_id: 'med-6', generic_salt: 'Pantoprazole (40mg) + Domperidone (30mg)', batch_no: 'PT-2026-X4', expiry_date: getDateOffsetDays(390), mrp: 185.00, purchase_rate: 142.50, quantity_received: 40, discount_for_customer: 18.00 },
      { medicine_name: 'Telma 40', matched_med_id: 'med-12', generic_salt: 'Telmisartan (40mg)', batch_no: 'TL-2026-K2', expiry_date: getDateOffsetDays(360), mrp: 145.00, purchase_rate: 110.00, quantity_received: 50, discount_for_customer: 15.00 }
    ];
  }

  res.json({
    success: true,
    invoice_metadata: {
      invoice_number: invoiceNo,
      distributor_name: distributor,
      distributor_dl: 'KA-BLR-DL-WH-88902',
      invoice_date: new Date().toISOString().split('T')[0],
      total_items_count: items.length
    },
    line_items: items
  });
});

app.post('/api/partner/invoice/commit', authenticateJwt, requireRole('shop_owner'), requireOwnedShop, (req, res) => {
  const shop = req.ownedShop;
  const { items = [] } = req.body;
  if (!items.length) return res.status(400).json({ error: 'Invoice items cannot be empty.' });

  let added = 0;
  let updated = 0;
  const fdaWarnings = [];

  items.forEach(item => {
    const med = medicines.find(m => m.id === item.matched_med_id || m.brand_name.toLowerCase() === (item.medicine_name || '').toLowerCase());
    if (!med) return;
    const banMatch = checkDrugOrBatchBan(med.brand_name, med.generic_salt, item.batch_no);
    if (banMatch) {
      fdaWarnings.push({ medicine_name: med.brand_name, reason: banMatch.reason });
    }
    const disc = item.discount_for_customer ?? shop.flat_store_discount;
    const existing = shopInventory.find(i => i.shop_id === shop.id && i.medicine_id === med.id);
    if (existing) {
      existing.stock_qty += parseInt(item.quantity_received, 10) || 10;
      existing.batch_no = item.batch_no || existing.batch_no;
      existing.expiry_date = item.expiry_date || existing.expiry_date;
      existing.discount_percent = disc;
      existing.selling_price = parseFloat((med.mrp * (1 - disc / 100)).toFixed(2));
      updated++;
    } else {
      shopInventory.unshift({
        id: `inv-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        shop_id: shop.id,
        medicine_id: med.id,
        selling_price: parseFloat((med.mrp * (1 - disc / 100)).toFixed(2)),
        discount_percent: disc,
        stock_qty: parseInt(item.quantity_received, 10) || 10,
        batch_no: item.batch_no || 'INV-BATCH',
        expiry_date: item.expiry_date || getDateOffsetDays(365),
        authenticity_status: banMatch ? 'PROHIBITED_SALE' : 'VERIFIED_AUTHENTIC',
        wholesaler_dl: 'KA-BLR-DL-WH-88902'
      });
      added++;
    }
  });

  res.json({
    success: true,
    message: `Ingested invoice into ${shop.shop_name} (${added} added, ${updated} updated).`,
    fda_warnings: fdaWarnings
  });
});

// ============================================================================
// UNIFIED VISION AI STRUCTURED OCR & BULK INVENTORY UPSERT
// ============================================================================

function normalizeMedicineToken(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/\b(tab|tablet|tablets|cap|capsule|capsules|syp|syrup|inj|injection|gel|ointment|drop|drops|sachet|mg|mcg|ml|gm|iu)\b\.?/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Fuzzy-match an extracted brand/salt string against the non-banned catalog. */
function matchExtractedMedicine(medicineName, genericSalt) {
  const rawName = String(medicineName || '').trim().toLowerCase();
  const rawSalt = String(genericSalt || '').trim().toLowerCase();
  const normName = normalizeMedicineToken(rawName);
  const normSalt = normalizeMedicineToken(rawSalt);
  const nameTokens = normName.split(/\s+/).filter(t => t.length >= 2);
  const saltTokens = normSalt.split(/\s+/).filter(t => t.length >= 3);

  const activeCatalog = medicines.filter(
    m => !m.is_banned && !checkDrugOrBatchBan(m.brand_name, m.generic_salt, null)
  );

  let bestMed = null;
  let bestScore = 0;

  for (const med of activeCatalog) {
    const brandLower = med.brand_name.toLowerCase();
    const saltLower = med.generic_salt.toLowerCase();
    const brandNorm = normalizeMedicineToken(brandLower);
    const saltNorm = normalizeMedicineToken(saltLower);

    let score = 0;
    if (rawName && brandLower === rawName) {
      score = 100;
    } else if (normName && brandNorm === normName) {
      score = 92;
    } else if (normName && (brandNorm.includes(normName) || normName.includes(brandNorm))) {
      score = 78;
    } else if (nameTokens.length > 0) {
      const brandHits = nameTokens.filter(t => brandNorm.includes(t)).length;
      if (brandHits > 0) score += Math.round((brandHits / nameTokens.length) * 65);
    }

    if (saltTokens.length > 0) {
      const saltHits = saltTokens.filter(t => saltNorm.includes(t)).length;
      if (saltHits > 0) {
        score = Math.max(score, Math.round((saltHits / saltTokens.length) * 55));
        score += Math.round((saltHits / saltTokens.length) * 15);
      }
    } else if (normSalt && saltNorm.includes(normSalt)) {
      score = Math.max(score, 55);
    }

    if (score > bestScore) {
      bestScore = score;
      bestMed = med;
    }
  }

  if (!bestMed || bestScore < 40) {
    return {
      matched_medicine_id: null,
      matched_brand_name: null,
      schedule_type: 'OTC',
      mrp: null,
      generic_alternatives: []
    };
  }

  const genericAlternatives = activeCatalog
    .filter(other => other.id !== bestMed.id && other.generic_salt.toLowerCase() === bestMed.generic_salt.toLowerCase())
    .sort((a, b) => a.mrp - b.mrp)
    .map(alt => ({
      id: alt.id,
      brand_name: alt.brand_name,
      generic_salt: alt.generic_salt,
      manufacturer: alt.manufacturer,
      schedule_type: alt.schedule_type,
      mrp: alt.mrp,
      savings_vs_brand: parseFloat(Math.max(0, bestMed.mrp - alt.mrp).toFixed(2))
    }));

  return {
    matched_medicine_id: bestMed.id,
    matched_brand_name: bestMed.brand_name,
    schedule_type: bestMed.schedule_type,
    mrp: bestMed.mrp,
    generic_alternatives: genericAlternatives
  };
}

function normalizeExpiryDate(rawDate) {
  const s = String(rawDate || '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  if (/^\d{4}-\d{2}$/.test(s)) return `${s}-28`;
  const slashYm = s.match(/^(\d{2})\/(\d{4})$/);
  if (slashYm) return `${slashYm[2]}-${slashYm[1]}-28`;
  const slashY2 = s.match(/^(\d{2})\/(\d{2})$/);
  if (slashY2) return `20${slashY2[2]}-${slashY2[1]}-28`;
  const dmy = s.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().split('T')[0];
  }
  return '';
}

function safeUnlink(filePath) {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // Non-fatal cleanup failure
  }
}

const handleOcrFileUpload = (req, res, next) => {
  uploadOcrMulter.single('file')(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: 'File is too large. Maximum allowed size is 10 MB.' });
      }
      return res.status(err.statusCode || 400).json({
        error: err.message || 'Invalid file upload. Accepted formats: JPEG, PNG, WEBP, and PDF.'
      });
    }
    next();
  });
};

async function callGeminiVisionOcr({ fileBuffer, mimeType, mode }) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    const err = new Error('Vision OCR is unavailable: GEMINI_API_KEY is not configured on the server.');
    err.statusCode = 503;
    throw err;
  }

  const normalizedMime = mimeType === 'image/jpg' ? 'image/jpeg' : mimeType;

  const isPrescription = mode === 'prescription';
  const systemInstruction = isPrescription
    ? [
        'You are an expert Indian pharmacy prescription OCR system.',
        'Extract every prescribed medicine from the uploaded doctor prescription image or PDF.',
        'Accurately interpret handwritten or printed shorthand (Tab., Cap., Syp., Inj., 500mg, 650mg, OD/BD/TDS, SOS, x 5 days).',
        'Calculate suggested_qty as integer strips/units (minimum 1).',
        'Set confidence to "low" if handwriting or text for a medicine is ambiguous or partially obscured.',
        'If the image is completely blurry, blank, upside-down unreadable, or does not contain a prescription, set unreadable=true and explain briefly in unreadable_reason.'
      ].join(' ')
    : [
        'You are an expert wholesale pharmacy distributor invoice OCR engine for Indian pharmacies.',
        'Extract invoice_no, supplier_name, and EVERY medicine line item from the distributor bill/invoice.',
        'For each line item extract medicine_name, generic_salt (if shown or inferred cleanly), batch_no, expiry_date normalized to YYYY-MM-DD (use last day of month such as 28 if only MM/YY is printed), stock_qty (integer quantity received including free qty if clear), mrp, selling_price (default to mrp if not separately printed), and discount_percent.',
        'Set confidence to "low" when any field like batch_no, expiry_date, qty, or medicine_name is blurred or hard to read.',
        'If the document is unreadable or not a medicine invoice/bill, set unreadable=true and explain briefly in unreadable_reason.'
      ].join(' ');

  const responseSchema = isPrescription
    ? {
        type: 'OBJECT',
        properties: {
          unreadable: { type: 'BOOLEAN' },
          unreadable_reason: { type: 'STRING' },
          doctor_name: { type: 'STRING' },
          medicines: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                raw_text: { type: 'STRING' },
                medicine_name: { type: 'STRING' },
                generic_salt: { type: 'STRING' },
                dosage: { type: 'STRING' },
                suggested_qty: { type: 'INTEGER' },
                confidence: { type: 'STRING', enum: ['high', 'low'] }
              },
              required: ['raw_text', 'medicine_name', 'generic_salt', 'dosage', 'suggested_qty', 'confidence']
            }
          }
        },
        required: ['medicines']
      }
    : {
        type: 'OBJECT',
        properties: {
          unreadable: { type: 'BOOLEAN' },
          unreadable_reason: { type: 'STRING' },
          invoice_no: { type: 'STRING' },
          supplier_name: { type: 'STRING' },
          items: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                medicine_name: { type: 'STRING' },
                generic_salt: { type: 'STRING' },
                batch_no: { type: 'STRING' },
                expiry_date: { type: 'STRING' },
                stock_qty: { type: 'INTEGER' },
                mrp: { type: 'NUMBER' },
                selling_price: { type: 'NUMBER' },
                discount_percent: { type: 'NUMBER' },
                confidence: { type: 'STRING', enum: ['high', 'low'] }
              },
              required: [
                'medicine_name',
                'generic_salt',
                'batch_no',
                'expiry_date',
                'stock_qty',
                'mrp',
                'selling_price',
                'discount_percent',
                'confidence'
              ]
            }
          }
        },
        required: ['invoice_no', 'supplier_name', 'items']
      };

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
  const payload = {
    systemInstruction: { parts: [{ text: systemInstruction }] },
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: isPrescription
              ? 'Extract all prescribed medicines from this prescription document strictly matching the JSON schema.'
              : 'Extract invoice metadata and every medicine line item from this distributor bill strictly matching the JSON schema.'
          },
          {
            inlineData: {
              mimeType: normalizedMime,
              data: fileBuffer.toString('base64')
            }
          }
        ]
      }
    ],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: 'application/json',
      responseSchema
    }
  };

  let response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
  } catch (networkErr) {
    const err = new Error(`Failed to reach Vision AI service: ${networkErr.message}`);
    err.statusCode = 502;
    throw err;
  }

  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const apiMsg = body?.error?.message || `Vision AI provider returned HTTP ${response.status}.`;
    const err = new Error(apiMsg);
    err.statusCode = response.status === 400 ? 400 : 502;
    throw err;
  }

  const rawText = body?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    const err = new Error('Could not read text from the uploaded document. Please try a clearer image.');
    err.statusCode = 422;
    throw err;
  }

  try {
    return JSON.parse(rawText);
  } catch {
    const err = new Error('Vision AI returned malformed extraction data. Please re-scan with better lighting.');
    err.statusCode = 422;
    throw err;
  }
}

app.post(
  '/api/ocr/extract',
  authenticateJwt,
  requireRole('customer', 'shop_owner', 'admin'),
  handleOcrFileUpload,
  async (req, res) => {
    const mode = String(req.body?.mode || '').trim();
    if (!['prescription', 'distributor_bill'].includes(mode)) {
      safeUnlink(req.file?.path);
      return res.status(400).json({ error: "Invalid extraction mode. Use 'prescription' or 'distributor_bill'." });
    }

    if (mode === 'distributor_bill' && req.user.role === 'customer') {
      safeUnlink(req.file?.path);
      return res.status(403).json({ error: 'Only verified pharmacy partners or admins can scan distributor bills.' });
    }

    if (mode === 'prescription' && req.user.role === 'shop_owner') {
      safeUnlink(req.file?.path);
      return res.status(403).json({ error: 'Shop owners should use distributor_bill mode for wholesale invoices.' });
    }

    if (!req.file) {
      return res.status(400).json({
        error: 'No document uploaded. Please choose or capture a JPEG, PNG, WEBP image or PDF.'
      });
    }

    try {
      const fileBuffer = fs.readFileSync(req.file.path);
      const extracted = await callGeminiVisionOcr({
        fileBuffer,
        mimeType: (req.file.mimetype || '').toLowerCase(),
        mode
      });

      if (extracted.unreadable) {
        safeUnlink(req.file.path);
        return res.status(422).json({
          error:
            extracted.unreadable_reason ||
            'The uploaded image appears too blurry or unreadable. Please capture a clear, well-lit photo and try again.'
        });
      }

      if (mode === 'prescription') {
        const rawMeds = Array.isArray(extracted.medicines) ? extracted.medicines : [];
        if (rawMeds.length === 0) {
          safeUnlink(req.file.path);
          return res.status(422).json({
            error: 'No medicines could be detected on this prescription. Please upload a clearer image.'
          });
        }

        const matchedMeds = rawMeds.map((item, idx) => {
          const match = matchExtractedMedicine(item.medicine_name, item.generic_salt);
          return {
            temp_id: `rx-item-${Date.now()}-${idx}`,
            raw_text: String(item.raw_text || item.medicine_name || '').trim(),
            medicine_name: String(item.medicine_name || '').trim(),
            generic_salt: String(item.generic_salt || '').trim(),
            dosage: String(item.dosage || '').trim(),
            suggested_qty: Math.max(1, parseInt(item.suggested_qty, 10) || 1),
            confidence: item.confidence === 'low' ? 'low' : 'high',
            ...match
          };
        });

        return res.json({
          success: true,
          mode: 'prescription',
          doctor_name: String(extracted.doctor_name || '').trim(),
          prescription_url: `/uploads/${req.file.filename}`,
          medicines: matchedMeds
        });
      }

      // mode === 'distributor_bill'
      const rawItems = Array.isArray(extracted.items) ? extracted.items : [];
      safeUnlink(req.file.path);

      if (rawItems.length === 0) {
        return res.status(422).json({
          error: 'No medicine line items could be extracted from this bill. Please upload a sharper invoice scan.'
        });
      }

      const items = rawItems.map((item, idx) => {
        const mrp = Math.max(0, parseFloat(item.mrp) || 0);
        const rawDisc = parseFloat(item.discount_percent);
        const rawSelling = parseFloat(item.selling_price);
        let discountPercent = Number.isFinite(rawDisc) ? Math.min(80, Math.max(0, rawDisc)) : 0;
        let sellingPrice = Number.isFinite(rawSelling) && rawSelling > 0 ? rawSelling : 0;

        if (!sellingPrice && mrp > 0) {
          sellingPrice = parseFloat((mrp * (1 - discountPercent / 100)).toFixed(2));
        } else if (sellingPrice > 0 && mrp > 0 && !Number.isFinite(rawDisc)) {
          discountPercent = parseFloat(Math.max(0, Math.min(80, ((mrp - sellingPrice) / mrp) * 100)).toFixed(1));
        }

        const batchNo = String(item.batch_no || '').trim().toUpperCase();
        const expiryDate = normalizeExpiryDate(item.expiry_date);
        const match = matchExtractedMedicine(item.medicine_name, item.generic_salt);

        return {
          temp_id: `bill-item-${Date.now()}-${idx}`,
          medicine_name: String(item.medicine_name || '').trim(),
          generic_salt: String(item.generic_salt || '').trim(),
          batch_no: batchNo,
          expiry_date: expiryDate,
          stock_qty: Math.max(1, parseInt(item.stock_qty, 10) || 1),
          mrp: parseFloat(mrp.toFixed(2)),
          selling_price: parseFloat(sellingPrice.toFixed(2)),
          discount_percent: parseFloat(discountPercent.toFixed(1)),
          confidence: item.confidence === 'low' || !batchNo || !expiryDate ? 'low' : 'high',
          matched_medicine_id: match.matched_medicine_id
        };
      });

      return res.json({
        success: true,
        mode: 'distributor_bill',
        invoice_no: String(extracted.invoice_no || '').trim(),
        supplier_name: String(extracted.supplier_name || '').trim(),
        items
      });
    } catch (err) {
      safeUnlink(req.file?.path);
      return res.status(err.statusCode || 500).json({
        error: err.message || 'Vision OCR extraction failed unexpectedly.'
      });
    }
  }
);

// Bulk Upsert Inventory (Human-in-the-loop reviewed OCR distributor bill)
app.post('/api/partner/inventory/bulk-upsert', authenticateJwt, requireRole('shop_owner'), requireOwnedShop, (req, res) => {
  const shop = req.ownedShop;
  const { invoice_no = '', supplier_name = '', items = [] } = req.body || {};

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Cannot save empty inventory list. Add at least one medicine row.' });
  }

  let addedCount = 0;
  let updatedCount = 0;
  let createdMedicinesCount = 0;
  const fdaWarnings = [];
  const upsertedItems = [];

  for (let idx = 0; idx < items.length; idx++) {
    const raw = items[idx];
    const medName = String(raw.medicine_name || '').trim();
    const genericSalt = String(raw.generic_salt || '').trim() || 'Generic Composition';
    const batchNo = String(raw.batch_no || '').trim().toUpperCase();
    const expiryDate = normalizeExpiryDate(raw.expiry_date);
    const stockQty = Math.max(1, parseInt(raw.stock_qty, 10) || 0);
    const mrp = Math.max(0.5, parseFloat(raw.mrp) || 0);

    if (!medName) {
      return res.status(400).json({ error: `Row ${idx + 1}: Medicine name is required.` });
    }
    if (!batchNo) {
      return res.status(400).json({ error: `Row ${idx + 1} (${medName}): Batch number is required before saving.` });
    }
    if (!expiryDate) {
      return res.status(400).json({ error: `Row ${idx + 1} (${medName}): Valid expiry date (YYYY-MM-DD) is required.` });
    }

    let med = medicines.find(
      m =>
        (raw.matched_medicine_id && m.id === raw.matched_medicine_id) ||
        m.brand_name.toLowerCase() === medName.toLowerCase()
    );

    if (!med) {
      med = {
        id: `med-${Date.now()}-${idx}`,
        brand_name: medName,
        generic_salt: genericSalt,
        manufacturer: supplier_name ? `${supplier_name} Supply` : 'Registered Pharma Manufacturer',
        mrp: parseFloat(mrp.toFixed(2)),
        schedule_type: ['OTC', 'H', 'H1', 'X'].includes(raw.schedule_type) ? raw.schedule_type : 'H',
        pack_size: '10 Tablets',
        category: 'General',
        is_banned: false
      };
      medicines.push(med);
      createdMedicinesCount++;
    }

    let discountPct = parseFloat(raw.discount_percent);
    let sellingPrice = parseFloat(raw.selling_price);
    const effectiveMrp = mrp > 0 ? mrp : med.mrp;

    if (Number.isFinite(sellingPrice) && sellingPrice > 0) {
      discountPct = effectiveMrp > 0
        ? Math.min(80, Math.max(0, parseFloat((((effectiveMrp - sellingPrice) / effectiveMrp) * 100).toFixed(1))))
        : 0;
    } else {
      discountPct = Number.isFinite(discountPct)
        ? Math.min(80, Math.max(0, discountPct))
        : shop.flat_store_discount;
      sellingPrice = parseFloat((effectiveMrp * (1 - discountPct / 100)).toFixed(2));
    }

    const banMatch = checkDrugOrBatchBan(med.brand_name, med.generic_salt, batchNo);
    const authStatus = banMatch
      ? (banMatch.ban_type === 'NSQ_SPURIOUS_BATCH' ? 'SUSPECT_NSQ' : 'PROHIBITED_SALE')
      : 'VERIFIED_AUTHENTIC';

    if (banMatch) {
      fdaWarnings.push({ medicine_name: med.brand_name, batch_no: batchNo, reason: banMatch.reason });
      complianceLogs.unshift({
        id: `log-${Date.now()}-${idx}`,
        shop_id: shop.id,
        shop_name: shop.shop_name,
        actor_user_id: req.user.sub,
        event_type: 'PROHIBITED_DRUG_FLAG',
        severity: 'CRITICAL',
        details: { medicine: med.brand_name, batch_no: batchNo, gazette: banMatch.gazette_ref },
        notes: `Distributor OCR bulk upsert flagged banned/NSQ batch: ${banMatch.reason}`,
        created_at: new Date().toISOString()
      });
    }

    const existing = shopInventory.find(
      i =>
        i.shop_id === shop.id &&
        i.medicine_id === med.id &&
        String(i.batch_no || '').trim().toUpperCase() === batchNo
    );

    if (existing) {
      existing.stock_qty += stockQty;
      existing.expiry_date = expiryDate;
      existing.discount_percent = discountPct;
      existing.selling_price = parseFloat(sellingPrice.toFixed(2));
      existing.authenticity_status = authStatus;
      if (invoice_no) existing.last_invoice_no = String(invoice_no).trim();
      if (supplier_name) existing.wholesaler_name = String(supplier_name).trim();
      updatedCount++;
      upsertedItems.push({ ...existing, ...evaluateInventoryRow(existing), medicine: med });
    } else {
      const newRow = {
        id: `inv-${Date.now()}-${idx}-${Math.floor(Math.random() * 1000)}`,
        shop_id: shop.id,
        medicine_id: med.id,
        selling_price: parseFloat(sellingPrice.toFixed(2)),
        discount_percent: discountPct,
        stock_qty: stockQty,
        batch_no: batchNo,
        expiry_date: expiryDate,
        authenticity_status: authStatus,
        wholesaler_dl: 'MP-IND-DL-WH-2026',
        wholesaler_name: supplier_name ? String(supplier_name).trim() : 'Verified Wholesale Distributor',
        last_invoice_no: invoice_no ? String(invoice_no).trim() : ''
      };
      shopInventory.unshift(newRow);
      addedCount++;
      upsertedItems.push({ ...newRow, ...evaluateInventoryRow(newRow), medicine: med });
    }
  }

  return res.json({
    success: true,
    added_count: addedCount,
    updated_count: updatedCount,
    created_medicines_count: createdMedicinesCount,
    fda_warnings: fdaWarnings,
    items: upsertedItems,
    message: `Updated ${shop.shop_name} inventory: ${addedCount} new batch(es) added, ${updatedCount} existing batch(es) incremented.`
  });
});

// Live 1-Hour Pickup Hold Queue scoped strictly to req.ownedShop.id
app.get('/api/partner/holds', authenticateJwt, requireRole('shop_owner'), requireOwnedShop, (req, res) => {
  const queue = pickupHolds.filter(h => h.shop_id === req.ownedShop.id);
  res.json({ success: true, count: queue.length, holds: queue });
});

// Accept / Reject / Complete Pickup Hold (strict shop ownership guard)
app.patch('/api/partner/holds/:holdId/status', authenticateJwt, requireRole('shop_owner'), requireOwnedShop, (req, res) => {
  const hold = pickupHolds.find(h => h.id === req.params.holdId);
  if (!hold) return res.status(404).json({ error: 'Pickup hold not found.' });

  if (hold.shop_id !== req.ownedShop.id) {
    return res.status(403).json({ error: 'Tenant Isolation Violation: Cannot manage holds for another pharmacy.' });
  }

  const { status, doctor_reg_no = 'KA-MED-49110' } = req.body;
  if (!['accepted', 'rejected', 'completed'].includes(status)) {
    return res.status(400).json({ error: "Allowed status transitions: 'accepted', 'rejected', 'completed'." });
  }

  if (status === 'completed' && hold.status !== 'completed') {
    hold.items.forEach(item => {
      const inv = shopInventory.find(i => i.shop_id === req.ownedShop.id && i.medicine_id === item.medicine_id);
      if (inv) {
        inv.stock_qty = Math.max(0, inv.stock_qty - item.qty);
      }
      if (item.schedule_type === 'H1' || item.schedule_type === 'H') {
        complianceLogs.unshift({
          id: `log-${Date.now()}-${Math.floor(Math.random() * 100)}`,
          shop_id: req.ownedShop.id,
          shop_name: req.ownedShop.shop_name,
          actor_user_id: req.user.sub,
          event_type: 'SCHEDULE_H1_DISPENSED',
          severity: 'INFO',
          details: {
            hold_code: hold.hold_code,
            medicine: item.brand_name,
            schedule_type: item.schedule_type,
            qty: item.qty,
            doctor_reg_no
          },
          notes: `Counter dispense completed by ${req.user.full_name} with prescription verification.`,
          created_at: new Date().toISOString()
        });
      }
    });
  }

  hold.status = status;
  hold.updated_at = new Date().toISOString();

  res.json({
    success: true,
    message: `Hold ${hold.hold_code} marked as ${status.toUpperCase()}.`,
    hold
  });
});

// ============================================================================
// 4. (admin) GOV REGULATOR / DRUG INSPECTOR PORTAL ROUTES
// ============================================================================

// List all shops for Admin Inspection Queue & Compliance Monitor
app.get('/api/admin/shops', authenticateJwt, requireRole('admin'), (req, res) => {
  const statusFilter = (req.query.status || 'ALL').toLowerCase();

  const enriched = shops.map(shop => {
    const owner = users.find(u => u.id === shop.owner_id);
    const invRows = shopInventory.filter(i => i.shop_id === shop.id).map(i => ({
      ...i,
      ...evaluateInventoryRow(i),
      medicine: medicines.find(m => m.id === i.medicine_id)
    }));

    const h1LogsCount = complianceLogs.filter(l => l.shop_id === shop.id && l.event_type === 'SCHEDULE_H1_DISPENSED').length;

    return {
      ...shop,
      owner_name: owner?.full_name || 'Registered Pharmacist',
      owner_phone: owner?.phone || '',
      total_batches: invRows.length,
      expired_batches_count: invRows.filter(r => r.is_expired).length,
      prohibited_or_nsq_count: invRows.filter(r => !r.is_authentic).length,
      authentic_batches_count: invRows.filter(r => r.is_authentic).length,
      h1_dispense_count: h1LogsCount,
      inventory_audit: invRows
    };
  });

  const filtered = statusFilter === 'all'
    ? enriched
    : enriched.filter(s => s.verification_status === statusFilter);

  res.json({
    success: true,
    counts: {
      total: enriched.length,
      pending: enriched.filter(s => s.verification_status === 'pending').length,
      verified: enriched.filter(s => s.verification_status === 'verified').length,
      suspended: enriched.filter(s => s.verification_status === 'suspended').length
    },
    shops: filtered
  });
});

// Toggle Pharmacy Verification Status ('verified' | 'suspended' | 'pending')
app.patch('/api/admin/shops/:shopId/verification', authenticateJwt, requireRole('admin'), (req, res) => {
  const shop = shops.find(s => s.id === req.params.shopId);
  if (!shop) return res.status(404).json({ error: 'Shop not found.' });

  const { verification_status, notes = '' } = req.body;
  if (!['pending', 'verified', 'suspended'].includes(verification_status)) {
    return res.status(400).json({ error: "Allowed verification_status: 'pending', 'verified', 'suspended'." });
  }

  const prevStatus = shop.verification_status;
  shop.verification_status = verification_status;
  shop.updated_at = new Date().toISOString();

  const eventType = verification_status === 'suspended'
    ? 'LICENSE_SUSPENDED'
    : prevStatus === 'suspended'
    ? 'LICENSE_REINSTATED'
    : 'LICENSE_APPROVED';

  complianceLogs.unshift({
    id: `log-${Date.now()}`,
    shop_id: shop.id,
    shop_name: shop.shop_name,
    actor_user_id: req.user.sub,
    event_type: eventType,
    severity: verification_status === 'suspended' ? 'CRITICAL' : 'INFO',
    details: {
      previous_status: prevStatus,
      new_status: verification_status,
      drug_license_no: shop.drug_license_no,
      inspector: req.user.full_name
    },
    notes: notes || `Admin updated license status from ${prevStatus} to ${verification_status}.`,
    created_at: new Date().toISOString()
  });

  res.json({
    success: true,
    message: `${shop.shop_name} is now '${verification_status.toUpperCase()}'.`,
    shop
  });
});

// Admin Compliance Dashboard & Violation Flags (Expired batches, High H1 volume, Banned Drugs)
app.get('/api/admin/compliance', authenticateJwt, requireRole('admin'), (req, res) => {
  const flaggedExpired = [];
  const flaggedProhibited = [];

  shopInventory.forEach(inv => {
    const shop = shops.find(s => s.id === inv.shop_id);
    const med = medicines.find(m => m.id === inv.medicine_id);
    const evalMeta = evaluateInventoryRow(inv);
    if (evalMeta.is_expired) {
      flaggedExpired.push({
        inventory_id: inv.id,
        shop_id: shop?.id,
        shop_name: shop?.shop_name,
        drug_license_no: shop?.drug_license_no,
        brand_name: med?.brand_name,
        batch_no: inv.batch_no,
        expiry_date: inv.expiry_date,
        days_expired: Math.abs(evalMeta.days_until_expiry),
        stock_qty: inv.stock_qty
      });
    }
    if (!evalMeta.is_authentic) {
      flaggedProhibited.push({
        inventory_id: inv.id,
        shop_id: shop?.id,
        shop_name: shop?.shop_name,
        drug_license_no: shop?.drug_license_no,
        brand_name: med?.brand_name,
        batch_no: inv.batch_no,
        authenticity_status: evalMeta.authenticity_status,
        reason: evalMeta.ban_reference?.reason || 'Prohibited substance or unverified spurious batch'
      });
    }
  });

  // High-volume Schedule H1 sales summary per shop
  const highVolumeH1 = shops.map(s => {
    const h1Logs = complianceLogs.filter(l => l.shop_id === s.id && l.event_type === 'SCHEDULE_H1_DISPENSED');
    const flaggedSpike = h1Logs.some(l => l.severity === 'WARNING');
    return {
      shop_id: s.id,
      shop_name: s.shop_name,
      drug_license_no: s.drug_license_no,
      h1_events_count: h1Logs.length,
      flagged_spike: flaggedSpike,
      latest_note: h1Logs[0]?.notes || 'Normal dispensing volume'
    };
  }).filter(x => x.h1_events_count > 0 || x.flagged_spike);

  res.json({
    success: true,
    summary: {
      total_shops: shops.length,
      verified_shops: shops.filter(s => s.verification_status === 'verified').length,
      pending_shops: shops.filter(s => s.verification_status === 'pending').length,
      suspended_shops: shops.filter(s => s.verification_status === 'suspended').length,
      expired_batches_count: flaggedExpired.length,
      prohibited_batches_count: flaggedProhibited.length,
      total_compliance_logs: complianceLogs.length
    },
    flagged_expired_batches: flaggedExpired,
    flagged_prohibited_batches: flaggedProhibited,
    high_volume_h1_shops: highVolumeH1,
    compliance_logs: complianceLogs
  });
});

// Admin Confiscate Non-Compliant / Expired Stock from a Shop
app.post('/api/admin/shops/:shopId/confiscate', authenticateJwt, requireRole('admin'), (req, res) => {
  const shop = shops.find(s => s.id === req.params.shopId);
  if (!shop) return res.status(404).json({ error: 'Shop not found.' });

  const before = shopInventory.length;
  shopInventory = shopInventory.filter(inv => {
    if (inv.shop_id !== shop.id) return true;
    const evalMeta = evaluateInventoryRow(inv);
    return evalMeta.is_authentic && !evalMeta.is_expired;
  });

  const removedCount = before - shopInventory.length;

  complianceLogs.unshift({
    id: `log-${Date.now()}`,
    shop_id: shop.id,
    shop_name: shop.shop_name,
    actor_user_id: req.user.sub,
    event_type: 'PROHIBITED_DRUG_FLAG',
    severity: 'INFO',
    details: { confiscated_batches: removedCount, inspector: req.user.full_name },
    notes: `Confiscated ${removedCount} expired/prohibited/NSQ batch(es) during FDA compliance enforcement.`,
    created_at: new Date().toISOString()
  });

  res.json({
    success: true,
    message: `Confiscated ${removedCount} non-compliant/expired batch(es) from ${shop.shop_name}.`
  });
});

// Admin Prohibited Drugs Management
app.get('/api/admin/banned-drugs', authenticateJwt, requireRole('admin'), (req, res) => {
  res.json({ success: true, count: bannedDrugs.length, banned_drugs: bannedDrugs });
});

app.post('/api/admin/banned-drugs', authenticateJwt, requireRole('admin'), (req, res) => {
  const { drug_name, generic_salt = '', ban_type = 'PROHIBITED_FDC', gazette_ref, reason, batch_pattern = 'ALL_BATCHES' } = req.body;
  if (!drug_name || !reason) {
    return res.status(400).json({ error: 'Drug name and prohibition reason are required.' });
  }

  const newBan = {
    id: `ban-${Date.now()}`,
    drug_name: drug_name.trim(),
    generic_salt: generic_salt.trim() || drug_name.trim(),
    ban_type,
    gazette_ref: gazette_ref?.trim() || `CDSCO-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 899)}`,
    reason: reason.trim(),
    severity: 'CRITICAL',
    batch_pattern: batch_pattern.trim().toUpperCase() || 'ALL_BATCHES',
    issued_by: req.user.full_name,
    issued_at: new Date().toISOString()
  };
  bannedDrugs.unshift(newBan);

  res.status(201).json({ success: true, banned_drug: newBan });
});

app.delete('/api/admin/banned-drugs/:id', authenticateJwt, requireRole('admin'), (req, res) => {
  const idx = bannedDrugs.findIndex(b => b.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Ban rule not found.' });
  bannedDrugs.splice(idx, 1);
  res.json({ success: true, message: 'Prohibition order lifted.' });
});

// PostGIS Geospatial Shortage Heatmap (Stock Availability across City Zones)
app.get('/api/admin/analytics/heatmap', authenticateJwt, requireRole('admin'), (req, res) => {
  const categories = ['Antibiotic', 'Analgesic', 'Gastrointestinal', 'Cardiovascular', 'Anti-Allergic', 'OTC'];
  const zones = [...new Set(shops.map(s => s.city_zone))];

  const heatmap = zones.map(zone => {
    const zoneVerifiedShops = shops.filter(s => s.city_zone === zone && s.verification_status === 'verified');
    const zoneShopIds = zoneVerifiedShops.map(s => s.id);
    const zoneInv = shopInventory.filter(i => zoneShopIds.includes(i.shop_id) && evaluateInventoryRow(i).is_sellable_to_customer);

    const categoryCoverage = categories.map(cat => {
      const catMedIds = medicines.filter(m => m.category === cat && !m.is_banned).map(m => m.id);
      const totalUnits = zoneInv.filter(i => catMedIds.includes(i.medicine_id)).reduce((s, r) => s + r.stock_qty, 0);
      let status = 'OPTIMAL';
      if (totalUnits === 0) status = 'CRITICAL_SHORTAGE';
      else if (totalUnits < 35) status = 'LOW_STOCK';

      return { category: cat, units_available: totalUnits, status };
    });

    const criticalCategories = categoryCoverage.filter(c => c.status === 'CRITICAL_SHORTAGE').length;

    return {
      city_zone: zone,
      verified_shops_count: zoneVerifiedShops.length,
      pending_or_suspended_count: shops.filter(s => s.city_zone === zone && s.verification_status !== 'verified').length,
      total_sellable_units: zoneInv.reduce((s, r) => s + r.stock_qty, 0),
      shortage_alerts_count: criticalCategories,
      categories: categoryCoverage
    };
  });

  res.json({ success: true, zones: heatmap });
});

// ============================================================================
// 5. REGULATION-COMPLIANT SYMPTOM TRIAGE & OTC CHATBOT ENGINE (/api/chat/*)
// ============================================================================

const OTC_USAGE_DEFAULTS = {
  'med-3': {
    usage_note: '1 tablet every 6–8 hours after food for mild-to-moderate fever or body ache (max 3g/day).',
    safety_warning: 'Adults 18+ only. Avoid exceeding 4 tablets in 24 hrs; avoid if allergic to Paracetamol or with liver disease.'
  },
  'med-4': {
    usage_note: '1 tablet every 6–8 hours after food for rapid mild headache or fever relief.',
    safety_warning: 'Adults 18+ only. Keep at least 6 hours between doses and verify no other Paracetamol product is taken.'
  },
  'med-14': {
    usage_note: 'Dissolve 1 sachet in 1 litre of clean drinking water; sip small amounts frequently to restore electrolytes.',
    safety_warning: 'Adults 18+. Consume solution within 24 hours; seek a doctor if vomiting persists.'
  },
  'med-16': {
    usage_note: '1 capsule once daily after meal as supportive B-complex & Zinc nutrition during recovery.',
    safety_warning: 'Adults 18+. General OTC nutritional supplement; not a replacement for medical care.'
  },
  'med-17': {
    usage_note: 'Apply a thin layer gently over affected muscle or neck/shoulder area up to 3 times daily.',
    safety_warning: 'External OTC use only. Do not apply on broken skin or open wounds; wash hands after use.'
  },
  'med-20': {
    usage_note: 'Chew 1–2 tablets after meals or at bedtime for mild acidity, heartburn, and gas.',
    safety_warning: 'Adults 18+ only. Avoid in severe kidney impairment; space 2 hours apart from other oral medicines.'
  },
  'med-21': {
    usage_note: '1–2 drops per nostril up to 2 times daily for cold-related nasal congestion.',
    safety_warning: 'Adults 18+ only. Do not use continuously for more than 5 days.'
  }
};

// Tool 1: search_otc_medicines(symptom_tag, generic_salt) — STRICTLY WHERE schedule_type = 'OTC'
function toolSearchOtcMedicines({
  symptom_tag = '',
  generic_salt = '',
  user_lat = DEFAULT_CITY_CENTER.lat,
  user_lng = DEFAULT_CITY_CENTER.lng,
  radius_km = 5.0,
  weight_kg = '',
  chronic_conditions = ''
}) {
  const tag = symptom_tag.toLowerCase();
  const saltQuery = generic_salt.toLowerCase();
  const condLower = String(chronic_conditions || '').toLowerCase();
  const hasDiabetes = /diabet|sugar/.test(condLower) && !/no diabet/.test(condLower);
  const hasBp = /(\bbp\b|blood pressure|hypertension)/.test(condLower) && !/no bp|no diabetes, bp/.test(condLower);
  const weightNum = parseFloat(String(weight_kg || '').replace(/[^0-9.]/g, '')) || 0;

  // HARD REGULATORY FILTER: NEVER return Schedule H, H1, or X
  const otcCatalog = medicines.filter(m => m.schedule_type === 'OTC' && !m.is_banned);

  let matchedIds = [];
  if (tag.includes('fever') || tag.includes('body') || tag.includes('flu')) {
    matchedIds = ['med-3', 'med-14', 'med-16'];
  } else if (tag.includes('cold') || tag.includes('congestion') || tag.includes('cough') || tag.includes('runny')) {
    matchedIds = ['med-21', 'med-3', 'med-16'];
  } else if (tag.includes('headache') || tag.includes('migraine') || tag.includes('pain')) {
    matchedIds = ['med-4', 'med-3', 'med-17'];
  } else if (tag.includes('acidity') || tag.includes('gas') || tag.includes('heartburn') || tag.includes('stomach')) {
    matchedIds = ['med-20', 'med-14'];
  }

  let selectedOtc = otcCatalog.filter(m => {
    if (matchedIds.includes(m.id)) return true;
    if (saltQuery && m.generic_salt.toLowerCase().includes(saltQuery)) return true;
    if (tag && (m.brand_name.toLowerCase().includes(tag) || m.category.toLowerCase().includes(tag) || m.description.toLowerCase().includes(tag))) return true;
    return false;
  });

  // Safety comorbidity filter:
  // - Exclude nasal vasoconstrictor decongestants (med-21 Oxymetazoline) for BP / Hypertension
  // - Exclude glucose-containing ORS (med-14) when alternative OTC items exist for Diabetes or BP
  const safeFiltered = selectedOtc.filter(m => {
    if (hasBp && m.id === 'med-21') return false;
    if ((hasDiabetes || hasBp) && m.id === 'med-14') return false;
    return true;
  });

  if (safeFiltered.length > 0) {
    selectedOtc = safeFiltered;
  } else if (selectedOtc.length === 0) {
    selectedOtc = otcCatalog.filter(m => ['med-3', 'med-16'].includes(m.id));
  }

  if (selectedOtc.length === 0) {
    selectedOtc = otcCatalog.filter(m => ['med-3', 'med-20'].includes(m.id));
  }

  // Sort in preference order of matchedIds if available
  selectedOtc.sort((a, b) => {
    const idxA = matchedIds.indexOf(a.id);
    const idxB = matchedIds.indexOf(b.id);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.mrp - b.mrp;
  });

  // Check PostGIS ST_DWithin verified shop availability
  const nearbyVerified = shops
    .filter(s => s.verification_status === 'verified' && s.is_open)
    .map(s => ({
      ...s,
      distance_km: parseFloat(calculateHaversineDistance(user_lat, user_lng, s.lat, s.lng).toFixed(2))
    }))
    .filter(s => s.distance_km <= radius_km);

  return selectedOtc.slice(0, 3).map(med => {
    const shopMatches = nearbyVerified
      .map(shop => {
        const inv = shopInventory.find(i => i.shop_id === shop.id && i.medicine_id === med.id);
        const evalMeta = inv ? evaluateInventoryRow(inv) : null;
        if (!inv || !evalMeta?.is_sellable_to_customer) return null;
        return {
          shop_id: shop.id,
          shop_name: shop.shop_name,
          distance_km: shop.distance_km,
          selling_price: inv.selling_price,
          discount_percent: inv.discount_percent,
          stock_qty: inv.stock_qty
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.selling_price - b.selling_price || a.distance_km - b.distance_km);

    const defaults = OTC_USAGE_DEFAULTS[med.id] || {
      usage_note: med.otc_usage_note || med.description,
      safety_warning: med.otc_safety_warning || 'Adults 18+ only. Follow label instructions and stop if symptoms persist.'
    };

    const weightNote =
      weightNum > 0 && weightNum < 50
        ? `[Weight ${weight_kg}: Lower adult weight (<50 kg) — consult pharmacist for 500mg/reduced adult dose instead of 650mg.] `
        : weightNum >= 50
        ? `[Weight ${weight_kg}: Standard adult OTC dose applies.] `
        : '';

    const conditionNotes = [];
    if (hasDiabetes) {
      conditionNotes.push('Diabetes precaution: verify sugar-free tablet/preparation & monitor blood glucose.');
    }
    if (hasBp) {
      conditionNotes.push('BP precaution: nasal/oral decongestants & NSAIDs excluded; monitor blood pressure.');
    }

    return {
      medicine_id: med.id,
      id: med.id,
      brand_name: med.brand_name,
      generic_salt: med.generic_salt,
      schedule_type: 'OTC', // Guaranteed OTC
      mrp: med.mrp,
      pack_size: med.pack_size,
      usage_note: `${weightNote}${defaults.usage_note}`,
      safety_warning: conditionNotes.length > 0
        ? `${conditionNotes.join(' ')} ${defaults.safety_warning}`
        : defaults.safety_warning,
      nearest_verified_shop: shopMatches[0] || null,
      verified_shops_count: shopMatches.length
    };
  });
}

// Tool 2: add_to_medishop_basket(medicine_ids[])
function toolAddToMedishopBasket(medicineIds = []) {
  return medicineIds
    .map(id => medicines.find(m => m.id === id && m.schedule_type === 'OTC' && !m.is_banned))
    .filter(Boolean)
    .map(m => ({ ...m, qty: 1 }));
}

// Tool 3: request_doctor_consult(triage_summary)
function toolRequestDoctorConsult({ customer_id, session_id, symptoms_summary }) {
  const consult = {
    id: `consult-${Date.now()}`,
    customer_id,
    session_id: session_id || null,
    symptoms_summary: typeof symptoms_summary === 'string' ? symptoms_summary : JSON.stringify(symptoms_summary),
    doctor_notes: null,
    e_prescription_url: null,
    status: 'requested',
    created_at: new Date().toISOString()
  };
  doctorConsults.unshift(consult);

  if (session_id) {
    const sess = chatSessions.find(s => s.id === session_id);
    if (sess) sess.escalated_to_doctor = true;
  }

  return consult;
}

function detectSymptomTag(text = '') {
  const t = text.toLowerCase();
  if (t.includes('fever') || t.includes('temperature') || t.includes('body ache') || t.includes('chills')) return 'fever';
  if (t.includes('cold') || t.includes('flu') || t.includes('cough') || t.includes('runny nose') || t.includes('congestion')) return 'cold';
  if (t.includes('headache') || t.includes('migraine')) return 'headache';
  if (t.includes('acidity') || t.includes('gas') || t.includes('heartburn') || t.includes('reflux')) return 'acidity';
  return '';
}

function detectRedFlags(text = '', triage = {}) {
  const combined = `${text} ${triage.age_group || ''} ${triage.weight_kg || ''} ${triage.duration_severity || ''} ${triage.chronic_conditions || ''} ${triage.allergies_conditions || ''}`.toLowerCase();

  if (/(chest pain|chest tightness|pressure in chest|heart pain|angina)/.test(combined)) {
    return 'Chest pain / tightness detected — requires immediate clinical evaluation rather than OTC self-care.';
  }
  if (/(shortness of breath|difficulty breathing|breathless|can't breathe|wheezing)/.test(combined)) {
    return 'Breathing difficulty / shortness of breath detected — please seek urgent medical care.';
  }
  if (/(stiff neck|neck stiffness|worst headache|severe headache|blurred vision|fainting|confusion|seizure)/.test(combined)) {
    return 'Severe headache or neurological warning signs (e.g. stiff neck) require immediate doctor evaluation.';
  }
  if (/(pregnan|breastfeeding|expecting)/.test(combined)) {
    return 'Pregnancy / lactation requires direct physician guidance before taking any medication.';
  }
  if (/(102\.|103|104|105|> ?102|above 102|high fever|4 days|5 days|6 days|7 days|week|> ?3 days|more than 3 days)/.test(combined)) {
    return 'High fever (>102°F) or symptoms lasting >3 days exceed safe OTC self-care thresholds.';
  }
  if (/(pediatric|child|kid|baby|infant|toddler|under 12|under 18|\b[1-9]\s*yr|\b[1-9]\s*year|1[0-7]\s*year)/.test(combined)) {
    return 'Pediatric / minor patient dosing must be verified by a licensed physician or pediatrician.';
  }
  const weightVal = parseFloat(String(triage.weight_kg || '').replace(/[^0-9.]/g, ''));
  if (Number.isFinite(weightVal) && weightVal > 0 && weightVal < 35) {
    return `Patient weight (${triage.weight_kg}) is under 35 kg — weight-adjusted dosing must be verified by a doctor rather than adult OTC strength.`;
  }
  if (/(heart disease|cardiac|heart failure|kidney disease|kidney failure|renal|stroke|uncontrolled diabetes|uncontrolled bp|hypertensive crisis|very high bp|other chronic disease)/.test(combined)) {
    return 'Reported chronic disease (heart/kidney/asthma or uncontrolled Diabetes/BP) requires physician evaluation before taking OTC medications.';
  }
  if (/(allergic to|drug allergy|liver disease|cirrhosis|stomach ulcer|gi bleed|ulcer history)/.test(combined)) {
    return 'Reported drug allergy or liver/stomach contraindication requires personalized doctor consultation.';
  }
  return null;
}

function parseTriageFromMessage(text = '', currentTriage = {}) {
  const t = text.toLowerCase();
  const next = { ...currentTriage };

  const detectedSymptom = detectSymptomTag(text);
  if (detectedSymptom && !next.symptom) {
    next.symptom = detectedSymptom;
  }

  if (!next.age_group) {
    if (/(adult|18\+|above 18|\b[2-9][0-9]\s*(yrs?|years?)?\b|myself)/.test(t)) {
      next.age_group = 'Adult (18+ years)';
    } else if (/(pediatric|child|kid|baby|infant)/.test(t)) {
      next.age_group = 'Pediatric (<18 years)';
    }
  }

  if (!next.weight_kg) {
    const explicitWeightMatch =
      t.match(/\b(?:weight|wt)\s*(?:is|:)?\s*(\d{2,3}(?:\.\d)?)\s*(?:kg|kgs|kilograms?)?\b/i) ||
      t.match(/\b(\d{2,3}(?:\.\d)?)\s*(?:kg|kgs|kilograms?)\b/i);
    if (explicitWeightMatch) {
      next.weight_kg = `${explicitWeightMatch[1]} kg`;
    } else if (next.age_group && !/(f|°|deg|days?|yrs?|years?|mg)/i.test(t)) {
      const bareNum = t.trim().match(/^(\d{2,3}(?:\.\d)?)$/);
      if (bareNum) {
        const w = parseFloat(bareNum[1]);
        if (w >= 10 && w <= 250) next.weight_kg = `${w} kg`;
      }
    }
  }

  if (!next.duration_severity) {
    if (/(1 day|2 days|1-2 days|1–2 days|today|yesterday|mild|moderate|since morning|few hours)/.test(t)) {
      next.duration_severity = 'Mild-to-moderate, <= 3 days';
    } else if (/(4 days|5 days|week|> ?3 days|severe|high fever)/.test(t)) {
      next.duration_severity = 'Severe or > 3 days';
    }
  }

  if (!next.chronic_conditions) {
    if (/(no diabetes|no bp|no chronic|no other disease|no disease|no medical condition|no blood pressure)/.test(t)) {
      next.chronic_conditions = 'No Diabetes, BP, or chronic disease';
    } else {
      const detectedConditions = [];
      if (/(diabetes|diabetic|sugar)/.test(t)) detectedConditions.push('Diabetes');
      if (/(\bbp\b|blood pressure|hypertension)/.test(t)) detectedConditions.push('Blood Pressure (BP)');
      if (/(thyroid|asthma|heart|kidney|renal|epilepsy|arthritis)/.test(t)) detectedConditions.push(text.trim());
      if (detectedConditions.length > 0) {
        next.chronic_conditions = detectedConditions.join(' & ');
      }
    }
  }

  if (!next.allergies_conditions) {
    if (/(no allerg|no drug allerg|no condition|no liver|no stomach|healthy|nope|nothing)/.test(t) || t.trim() === 'none') {
      next.allergies_conditions = 'No known drug allergies or liver/stomach conditions';
    } else if (/(allergic|liver|ulcer)/.test(t)) {
      next.allergies_conditions = text.trim();
    }
  }

  return next;
}

// Get customer's chat history & active doctor consult tickets
app.get('/api/chat/sessions', authenticateJwt, requireRole('customer'), (req, res) => {
  const mySessions = chatSessions.filter(s => s.customer_id === req.user.sub).map(s => ({
    ...s,
    messages: chatMessages.filter(m => m.session_id === s.id)
  }));
  const myConsults = doctorConsults.filter(c => c.customer_id === req.user.sub);
  res.json({ success: true, sessions: mySessions, consults: myConsults });
});

// Core Symptom Triage Chatbot Endpoint (Streaming SSE + JSON, Strict OTC Tool Calling)
app.post('/api/chat/triage', authenticateJwt, requireRole('customer'), async (req, res) => {
  const {
    session_id,
    message = '',
    triage_patch = {},
    user_lat = DEFAULT_CITY_CENTER.lat,
    user_lng = DEFAULT_CITY_CENTER.lng,
    radius_km = 5.0,
    stream = false
  } = req.body;

  if (!message.trim() && Object.keys(triage_patch).length === 0) {
    return res.status(400).json({ error: 'Message or triage confirmation is required.' });
  }

  let session = session_id ? chatSessions.find(s => s.id === session_id && s.customer_id === req.user.sub) : null;
  if (!session) {
    session = {
      id: `chat-${Date.now()}`,
      customer_id: req.user.sub,
      triage_summary: {},
      escalated_to_doctor: false,
      created_at: new Date().toISOString()
    };
    chatSessions.unshift(session);
  }

  const userMsgText = message.trim() || Object.values(triage_patch).filter(Boolean).join(' • ');
  const userMsg = {
    id: `msg-${Date.now()}-u`,
    session_id: session.id,
    sender: 'user',
    message_text: userMsgText,
    suggested_medicines: [],
    created_at: new Date().toISOString()
  };
  chatMessages.push(userMsg);

  // Merge natural language & structured triage updates
  let updatedTriage = parseTriageFromMessage(userMsgText, { ...session.triage_summary, ...triage_patch });
  if (triage_patch.symptom) updatedTriage.symptom = triage_patch.symptom;
  if (triage_patch.age_group) updatedTriage.age_group = triage_patch.age_group;
  if (triage_patch.weight_kg) updatedTriage.weight_kg = triage_patch.weight_kg;
  if (triage_patch.duration_severity) updatedTriage.duration_severity = triage_patch.duration_severity;
  if (triage_patch.chronic_conditions) updatedTriage.chronic_conditions = triage_patch.chronic_conditions;
  if (triage_patch.allergies_conditions) updatedTriage.allergies_conditions = triage_patch.allergies_conditions;
  session.triage_summary = updatedTriage;

  const wantsDirectDoctor = /consult a doctor|book doctor|speak to a doctor|talk to doctor/i.test(userMsgText);
  const redFlagReason = detectRedFlags(userMsgText, updatedTriage);

  let botText = '';
  let suggestedCards = [];
  let quickReplies = [];
  let toolTrace = [];
  let redFlagAlert = null;

  // 1. RED-FLAG OR DIRECT DOCTOR ESCALATION CHECK
  if (redFlagReason || wantsDirectDoctor) {
    session.escalated_to_doctor = true;
    const reasonText = redFlagReason || 'User requested direct consultation with a registered physician.';
    redFlagAlert = {
      severity: 'HIGH',
      reason: reasonText,
      action_label: 'Consult a Doctor'
    };

    botText = `⚠️ Safety Escalation Notice: ${reasonText}\n\nUnder CDSCO and Telemedicine guidelines, I cannot suggest OTC medications for this situation. Please use the "Consult a Doctor" button below to connect immediately with a Registered Medical Practitioner who can evaluate you safely and issue an e-prescription if needed.`;

    complianceLogs.unshift({
      id: `log-${Date.now()}-rf`,
      shop_id: null,
      shop_name: 'AI Symptom Assistant (Customer Portal)',
      actor_user_id: req.user.sub,
      event_type: 'AI_RED_FLAG_ESCALATION',
      severity: 'WARNING',
      details: {
        session_id: session.id,
        reason: reasonText,
        triage_summary: updatedTriage,
        suggested_medicines_count: 0
      },
      notes: `Red-flag symptom detected; halted OTC suggestions and offered Doctor Consult escalation.`,
      created_at: new Date().toISOString()
    });
  } else {
    // 2. MANDATORY 5-STEP TRIAGE CONFIRMATION CHECK (Age, Weight, Duration, Diabetes/BP/Disease, Allergies)
    const missingAge = !updatedTriage.age_group;
    const missingWeight = !updatedTriage.weight_kg;
    const missingDuration = !updatedTriage.duration_severity;
    const missingChronic = !updatedTriage.chronic_conditions;
    const missingAllergy = !updatedTriage.allergies_conditions;

    if (!updatedTriage.symptom && (missingAge || missingWeight || missingDuration || missingChronic || missingAllergy)) {
      botText = `Hello! I can help check safe Over-the-Counter (OTC) options at nearby verified pharmacies for common adult ailments (fever, cold/flu, mild headache, acidity).\n\nWhat symptoms are you experiencing today?`;
      quickReplies = [
        { label: 'Fever & Body Ache', message: 'Fever & Body Ache', patch: { symptom: 'fever' } },
        { label: 'Cold & Flu', message: 'Cold & Flu', patch: { symptom: 'cold' } },
        { label: 'Mild Headache', message: 'Mild Headache', patch: { symptom: 'headache' } },
        { label: 'Acidity / Gas', message: 'Acidity / Gas', patch: { symptom: 'acidity' } }
      ];
    } else if (missingAge || missingWeight || missingDuration || missingChronic || missingAllergy) {
      const missingPrompts = [];
      if (missingAge) missingPrompts.push('• Patient age group (Adult 18+ or Pediatric)');
      if (missingWeight) missingPrompts.push('• Patient weight (in kg, e.g. 62 kg) for safe dosing');
      if (missingDuration) missingPrompts.push('• Symptom duration & severity (e.g., 1–2 days mild vs >102°F / >3 days)');
      if (missingChronic) missingPrompts.push('• Chronic diseases: Diabetes, High/Low BP, or any other medical condition');
      if (missingAllergy) missingPrompts.push('• Any known drug allergies or stomach/liver conditions');

      botText = `Before I recommend safe OTC options for your ${updatedTriage.symptom || 'symptoms'}, please confirm the remaining clinical safety details:\n${missingPrompts.join('\n')}`;

      if (missingAge) {
        quickReplies.push(
          { label: 'Adult (18+ years)', message: 'Patient is an adult (18+ years)', patch: { age_group: 'Adult (18+ years)' } },
          { label: 'Child / Pediatric (<18)', message: 'Patient is a child under 18', patch: { age_group: 'Pediatric (<18 years)' } }
        );
      } else if (missingWeight) {
        quickReplies.push(
          { label: '35–49 kg', message: 'Patient weight is 45 kg', patch: { weight_kg: '45 kg' } },
          { label: '50–69 kg', message: 'Patient weight is 62 kg', patch: { weight_kg: '62 kg' } },
          { label: '70–89 kg', message: 'Patient weight is 75 kg', patch: { weight_kg: '75 kg' } },
          { label: '90+ kg', message: 'Patient weight is 92 kg', patch: { weight_kg: '92 kg' } }
        );
      } else if (missingDuration) {
        quickReplies.push(
          { label: '1–2 days, Mild', message: 'Duration is 1-2 days, mild severity', patch: { duration_severity: '1-2 days, mild' } },
          { label: '>3 days or High Fever (>102°F)', message: 'High fever >102F for more than 3 days', patch: { duration_severity: 'Severe or > 3 days' } }
        );
      } else if (missingChronic) {
        quickReplies.push(
          { label: 'No Diabetes, BP, or Other Disease', message: 'No Diabetes, no BP, and no other chronic disease', patch: { chronic_conditions: 'None' } },
          { label: 'Have Diabetes', message: 'Patient has Diabetes', patch: { chronic_conditions: 'Diabetes' } },
          { label: 'Have High / Low BP', message: 'Patient has Blood Pressure (BP)', patch: { chronic_conditions: 'Blood Pressure (BP)' } },
          { label: 'Both Diabetes & BP', message: 'Patient has Diabetes and Blood Pressure (BP)', patch: { chronic_conditions: 'Diabetes & Blood Pressure (BP)' } },
          { label: 'Other Disease (Heart/Kidney)', message: 'Patient has another chronic disease (heart/kidney)', patch: { chronic_conditions: 'Other chronic disease' } }
        );
      } else if (missingAllergy) {
        quickReplies.push(
          { label: 'No allergies or liver/stomach issues', message: 'No known drug allergies or liver/stomach conditions', patch: { allergies_conditions: 'None' } },
          { label: 'Have drug allergy / liver issue', message: 'I have a drug allergy and liver/stomach history', patch: { allergies_conditions: 'Reported contraindication' } }
        );
      }
    } else {
      // 3. ALL 5 TRIAGE CRITERIA PASSED — EXECUTE STRICT OTC TOOL CALL WITH WEIGHT & COMORBIDITY CONTEXT
      const toolArgs = {
        symptom_tag: updatedTriage.symptom || userMsgText,
        generic_salt: '',
        user_lat,
        user_lng,
        radius_km,
        weight_kg: updatedTriage.weight_kg,
        chronic_conditions: updatedTriage.chronic_conditions
      };
      toolTrace.push({ name: 'search_otc_medicines', arguments: toolArgs });
      suggestedCards = toolSearchOtcMedicines(toolArgs);

      botText = `Thank you for confirming your safety profile (${updatedTriage.age_group}, Weight: ${updatedTriage.weight_kg}, ${updatedTriage.duration_severity}, Chronic History: ${updatedTriage.chronic_conditions}, Allergies: ${updatedTriage.allergies_conditions}).\n\nHere are **Over-the-Counter (OTC)** options filtered for your profile and verified in real time against nearby pharmacies via PostGIS:`;

      complianceLogs.unshift({
        id: `log-${Date.now()}-otc`,
        shop_id: null,
        shop_name: 'AI Symptom Assistant (Customer Portal)',
        actor_user_id: req.user.sub,
        event_type: 'AI_OTC_SUGGESTION',
        severity: 'INFO',
        details: {
          session_id: session.id,
          symptom: updatedTriage.symptom,
          weight_kg: updatedTriage.weight_kg,
          chronic_conditions: updatedTriage.chronic_conditions,
          medicine_ids: suggestedCards.map(c => c.medicine_id),
          schedule_types_verified: suggestedCards.map(c => c.schedule_type),
          non_otc_count: suggestedCards.filter(c => c.schedule_type !== 'OTC').length
        },
        notes: `AI suggested ${suggestedCards.length} strictly OTC item(s) after completing 5-step safety triage (incl. weight & Diabetes/BP check).`,
        created_at: new Date().toISOString()
      });
    }
  }

  const botMsg = {
    id: `msg-${Date.now()}-b`,
    session_id: session.id,
    sender: 'bot',
    message_text: botText,
    suggested_medicines: suggestedCards.map(c => c.medicine_id),
    suggested_cards: suggestedCards,
    red_flag_alert: redFlagAlert,
    quick_replies: quickReplies,
    tool_calls: toolTrace,
    created_at: new Date().toISOString()
  };
  chatMessages.push(botMsg);

  const finalPayload = {
    success: true,
    session_id: session.id,
    triage_summary: session.triage_summary,
    escalated_to_doctor: session.escalated_to_doctor,
    message: botMsg
  };

  const wantsStream = Boolean(stream) || (req.headers.accept || '').includes('text/event-stream');
  if (wantsStream) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    for (const tc of toolTrace) {
      res.write(`event: tool_call\ndata: ${JSON.stringify(tc)}\n\n`);
    }

    const words = botText.split(/(\s+)/);
    for (let i = 0; i < words.length; i += 3) {
      const chunk = words.slice(i, i + 3).join('');
      res.write(`event: token\ndata: ${JSON.stringify({ chunk })}\n\n`);
      await new Promise(r => setTimeout(r, 15));
    }

    res.write(`event: done\ndata: ${JSON.stringify(finalPayload)}\n\n`);
    return res.end();
  }

  return res.json(finalPayload);
});

// Tool 2 Endpoint: Add validated OTC items directly to customer basket
app.post('/api/chat/basket-add', authenticateJwt, requireRole('customer'), (req, res) => {
  const { medicine_ids = [] } = req.body;
  const validatedItems = toolAddToMedishopBasket(medicine_ids);
  if (validatedItems.length === 0) {
    return res.status(400).json({ error: 'Only valid non-banned OTC medicines can be added via the Symptom Assistant.' });
  }
  res.json({ success: true, added_items: validatedItems });
});

// Tool 3 Endpoint: Request Doctor Consultation (Handoff Queue)
app.post('/api/chat/consult', authenticateJwt, requireRole('customer'), (req, res) => {
  const { session_id, symptoms_summary = 'Patient requested doctor evaluation via triage assistant.' } = req.body;
  const consult = toolRequestDoctorConsult({
    customer_id: req.user.sub,
    session_id,
    symptoms_summary
  });

  if (session_id) {
    chatMessages.push({
      id: `msg-${Date.now()}-d`,
      session_id,
      sender: 'doctor',
      message_text: `Consultation ticket #${consult.id} received. An on-call Registered Medical Practitioner has been notified with your triage summary and will review shortly.`,
      suggested_medicines: [],
      created_at: new Date().toISOString()
    });
  }

  complianceLogs.unshift({
    id: `log-${Date.now()}-consult`,
    shop_id: null,
    shop_name: 'Telemedicine Consult Queue',
    actor_user_id: req.user.sub,
    event_type: 'AI_RED_FLAG_ESCALATION',
    severity: 'INFO',
    details: { consult_id: consult.id, session_id },
    notes: 'Customer escalated from AI Symptom Assistant to Registered Doctor Consultation queue.',
    created_at: new Date().toISOString()
  });

  res.status(201).json({
    success: true,
    message: 'Doctor consultation requested! A registered physician will review your symptom summary.',
    consult
  });
});

// Admin Read-Only Audit Endpoint for AI Chatbot Compliance
app.get('/api/admin/ai-audit', authenticateJwt, requireRole('admin'), (req, res) => {
  const aiLogs = complianceLogs.filter(l => l.event_type === 'AI_OTC_SUGGESTION' || l.event_type === 'AI_RED_FLAG_ESCALATION');
  const allSuggestedIds = chatMessages.flatMap(m => m.suggested_medicines || []);
  const nonOtcViolations = allSuggestedIds.filter(id => {
    const med = medicines.find(m => m.id === id);
    return !med || med.schedule_type !== 'OTC';
  });

  res.json({
    success: true,
    audit_summary: {
      total_chat_sessions: chatSessions.length,
      escalated_sessions_count: chatSessions.filter(s => s.escalated_to_doctor).length,
      doctor_consults_count: doctorConsults.length,
      total_otc_recommendations: allSuggestedIds.length,
      non_otc_schedule_violations: nonOtcViolations.length, // Must always remain 0
      zero_schedule_h_h1_x_verified: nonOtcViolations.length === 0
    },
    ai_logs: aiLogs,
    doctor_consults: doctorConsults
  });
});

// ============================================================================
// STATIC FRONTEND BUILD SERVING (SPA Fallback)
// ============================================================================
const frontendDist = path.join(__dirname, '../frontend/dist');
if (fs.existsSync(frontendDist)) {
  app.use(express.static(frontendDist));
  app.get('*', (req, res) => {
    res.sendFile(path.join(frontendDist, 'index.html'));
  });
}

function startServer(portToTry) {
  const server = app.listen(portToTry, () => {
    console.log(`Medishop Connect Multi-Tenant RBAC Server running on http://localhost:${portToTry}`);
  });
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      startServer(Number(portToTry) + 1);
    } else {
      console.error('Server error:', err);
    }
  });
}

startServer(PORT);
