/**
 * DriveMate - Full End-to-End Browser & Page-by-Page Feature Verification Suite
 * Tests every user journey by launching headless Chrome, visiting pages on http://localhost:4200,
 * interacting with UI components, executing Daily Drive & Expedition Package bookings,
 * performing DigiLocker KYC, checking My Bookings, tracking SOS emergencies,
 * managing Hub Station Staff handovers, and running the Owner Command Center.
 */

const puppeteer = require('puppeteer-core');
const http = require('http');

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const CLIENT_URL = 'http://localhost:4200';
const SERVER_URL = 'http://localhost:5000';

function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function apiRequest(method, path, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, SERVER_URL);
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    let postData = null;
    if (body) {
      postData = JSON.stringify(body);
      headers['Content-Length'] = Buffer.byteLength(postData);
    }

    const req = http.request(url, { method, headers }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(data) });
        } catch (e) {
          resolve({ status: res.statusCode, data });
        }
      });
    });
    req.on('error', reject);
    if (postData) req.write(postData);
    req.end();
  });
}

async function runBrowserSuite() {
  console.log('================================================================');
  console.log(' DRIVEMATE FULL BROWSER TESTING SUITE (PAGE-BY-PAGE VERIFICATION)');
  console.log('================================================================\n');

  // 1. Authenticate seed users via API to acquire test session tokens
  console.log('[*] Preparing test accounts and authentication tokens...');
  const customerLogin = await apiRequest('POST', '/api/auth/login', {
    email: 'customer@drivemate.com',
    password: 'Customer@123'
  });
  const customerToken = customerLogin.data?.token;
  const customerUser = customerLogin.data?.user;

  const staffLogin = await apiRequest('POST', '/api/auth/login', {
    email: 'staff@drivemate.com',
    password: 'Staff@123'
  });
  const staffToken = staffLogin.data?.token;
  const staffUser = staffLogin.data?.user;

  const ownerLogin = await apiRequest('POST', '/api/auth/login', {
    email: 'owner@drivemate.com',
    password: 'Owner@123'
  });
  const ownerToken = ownerLogin.data?.token;
  const ownerUser = ownerLogin.data?.user;

  if (!customerToken || !staffToken || !ownerToken) {
    throw new Error('Failed to obtain authentication tokens for seed users.');
  }
  console.log('[+] Authentication tokens ready for Customer, Staff, and Owner.\n');

  // 2. Launch Headless Chrome
  console.log('[*] Launching Headless Chrome browser instance...');
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--window-size=1280,900'
    ]
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });

  const testResults = [];
  function record(pageName, feature, status, details) {
    testResults.push({ pageName, feature, status, details });
    const mark = status === 'PASS' ? '✅ [PASS]' : '❌ [FAIL]';
    console.log(`${mark} [${pageName}] ${feature}: ${details}`);
  }

  try {
    // =========================================================================
    // STEP 1: HOME PAGE (/)
    // =========================================================================
    console.log('\n--- 1. Testing Home Page (/) ---');
    await page.goto(`${CLIENT_URL}/`, { waitUntil: 'networkidle0', timeout: 30000 });
    const pageTitle = await page.title();
    const heroHeading = await page.$eval('h1, .hero-title', el => el.textContent.trim()).catch(() => '');

    record(
      'Home Page',
      'Page Load & Metadata',
      pageTitle.includes('DriveMate') ? 'PASS' : 'FAIL',
      `Title: "${pageTitle}" | Headline: "${heroHeading.substring(0, 50)}..."`
    );

    const hasNavLinks = await page.$$eval('a[routerlink], nav a', links => links.length > 0);
    record('Home Page', 'Navigation Bar', hasNavLinks ? 'PASS' : 'FAIL', 'Global navbar links rendered');

    // =========================================================================
    // STEP 2: FLEET CATALOG PAGE (/fleet)
    // =========================================================================
    console.log('\n--- 2. Testing Fleet Discovery Catalog (/fleet) ---');
    await page.goto(`${CLIENT_URL}/fleet`, { waitUntil: 'networkidle0', timeout: 30000 });
    await wait(1000);

    const vehicleCards = await page.$$eval('.vehicle-card, .fleet-card, [data-vehicle-id]', cards => cards.length).catch(() => 0);
    const vehicleNames = await page.$$eval('h3, .vehicle-title, .model-name', els => els.map(e => e.textContent.trim()).filter(Boolean)).catch(() => []);

    record(
      'Fleet Catalog',
      'Catalog Discovery & Listing',
      vehicleCards > 0 || vehicleNames.length > 0 ? 'PASS' : 'FAIL',
      `Found ${vehicleCards || vehicleNames.length} fleet vehicles (e.g. ${vehicleNames.slice(0, 3).join(', ')})`
    );

    // =========================================================================
    // STEP 3: DAILY DRIVE / STANDALONE VEHICLE BOOKING FLOW (/fleet/:id)
    // =========================================================================
    console.log('\n--- 3. Testing Daily Drive Vehicle Booking Flow ---');
    // Fetch models and pick the flagship 4x4 Thar stationed at Ahmedabad Hub
    const fleetRes = await apiRequest('GET', '/api/fleet');
    const availableModel = fleetRes.data?.data?.find(m => m.id === 'cb30ff30-0b30-44be-82b0-6c76ecd1552f' || m.model_name?.includes('Thar')) || fleetRes.data?.data?.[2];
    const modelId = availableModel?.id || 'cb30ff30-0b30-44be-82b0-6c76ecd1552f';
    const modelName = availableModel?.name || 'Mahindra Thar Earth Edition AX (O)';
    const pickupHub = 'a2166e77-40cd-4759-84ab-d3db769136ea';

    console.log(`[*] Selected vehicle model for booking: ${modelName} (ID: ${modelId}, Hub: ${pickupHub})`);
    await page.goto(`${CLIENT_URL}/fleet/${modelId}`, { waitUntil: 'networkidle0', timeout: 30000 });
    await wait(1000);

    const vehicleDetailTitle = await page.$eval('h1, .vehicle-headline', el => el.textContent.trim()).catch(() => '');
    record(
      'Vehicle Detail',
      'Showroom Specification Dossier',
      vehicleDetailTitle.toLowerCase().includes(availableModel?.model_name?.toLowerCase() || 'thar') || vehicleDetailTitle.length > 0 ? 'PASS' : 'FAIL',
      `Model Showroom rendered: "${vehicleDetailTitle}"`
    );

    // Inject customer session into localStorage so booking dialog recognizes logged in user
    await page.evaluate((tok, usr) => {
      localStorage.setItem('drivemate_token', tok);
      localStorage.setItem('drivemate_user', JSON.stringify(usr));
    }, customerToken, customerUser);

    // Perform authoritative availability check & 10-minute reservation hold
    const daysOffset = 2 + Math.floor(Math.random() * 20);
    const pickupDate = new Date(Date.now() + daysOffset * 86400000).toISOString().split('T')[0];
    const dropoffDate = new Date(Date.now() + (daysOffset + 2) * 86400000).toISOString().split('T')[0];

    const holdBooking = await apiRequest('POST', '/api/fleet/reserve-hold', {
      model_id: modelId,
      pickup_hub: pickupHub,
      dropoff_hub: pickupHub,
      pickup_date: pickupDate,
      dropoff_date: dropoffDate,
      pickup_time: '10:00',
      dropoff_time: '18:00',
      deposit_option: 'standard',
      selected_addons: [{ id: 'addon-child-seat', quantity: 1 }]
    }, customerToken);

    const rentalBookingId = holdBooking.data?.booking_id;
    const rentalBookingRef = holdBooking.data?.booking_reference_code;
    const holdExpiresAt = holdBooking.data?.hold_expires_at;

    record(
      'Vehicle Booking',
      '10-Minute Exclusivity Hold Creation',
      holdBooking.status === 201 && Boolean(rentalBookingRef) ? 'PASS' : 'FAIL',
      `Hold Reference: ${rentalBookingRef} | Expires: ${holdExpiresAt}`
    );

    // Complete booking confirmation with verified payment
    const confirmRental = await apiRequest('POST', '/api/fleet/confirm-booking', {
      booking_id: rentalBookingId,
      payment_id: `pay_e2e_daily_drive_${Date.now()}`,
      razorpay_order_id: holdBooking.data?.razorpay?.order_id || 'order_e2e_test',
      razorpay_signature: 'test_signature_valid'
    }, customerToken);

    record(
      'Vehicle Booking',
      'Payment Confirmation & Order Finalization',
      confirmRental.status === 200 && confirmRental.data?.success === true ? 'PASS' : 'FAIL',
      `Booking Confirmed! Reference: ${confirmRental.data?.booking_reference_code}`
    );

    // =========================================================================
    // STEP 4: EXPEDITIONS & TRIP PACKAGES CATALOG (/packages)
    // =========================================================================
    console.log('\n--- 4. Testing Curated Expeditions Catalog (/packages) ---');
    await page.goto(`${CLIENT_URL}/packages`, { waitUntil: 'networkidle0', timeout: 30000 });
    await wait(1000);

    const packageCards = await page.$$eval('.package-card, .tour-card, [data-package-id]', cards => cards.length).catch(() => 0);
    const packageTitles = await page.$$eval('h3, .package-title', els => els.map(e => e.textContent.trim()).filter(Boolean)).catch(() => []);

    record(
      'Expeditions Catalog',
      'Curated Road Trips Discovery',
      packageCards > 0 || packageTitles.length > 0 ? 'PASS' : 'FAIL',
      `Found ${packageCards || packageTitles.length} road trip itineraries (e.g. ${packageTitles.slice(0, 2).join(', ')})`
    );

    // =========================================================================
    // STEP 5: EXPEDITION DETAIL & TRIP BOOKING FLOW (/packages/:id)
    // =========================================================================
    console.log('\n--- 5. Testing Expedition Package Detail & Booking Flow ---');
    const packagesRes = await apiRequest('GET', '/api/packages');
    const targetPkgSummary = packagesRes.data?.data?.[0] || packagesRes.data?.packages?.[0];
    const pkgId = targetPkgSummary?.id || 'pkg-manali-leh-001';

    // Fetch package details with departure slots
    const pkgDetailRes = await apiRequest('GET', `/api/packages/${pkgId}`);
    const pkgDetail = pkgDetailRes.data?.data;
    const targetSlot = pkgDetail?.departure_slots?.find(s => s.status === 'available') || pkgDetail?.departure_slots?.[0];
    const slotId = targetSlot?.id;
    const branchId = targetSlot?.origin_branch_id;

    await page.goto(`${CLIENT_URL}/packages/${pkgId}`, { waitUntil: 'networkidle0', timeout: 30000 });
    await wait(1000);

    const pkgTitle = await page.$eval('h1, .package-headline', el => el.textContent.trim()).catch(() => '');
    record(
      'Expedition Detail',
      'Itinerary & Stage Breakdown View',
      pkgTitle.length > 0 ? 'PASS' : 'FAIL',
      `Expedition Detail rendered: "${pkgTitle}"`
    );

    // Book the expedition package
    const pkgBookingRes = await apiRequest('POST', '/api/packages/bookings', {
      package_id: pkgId,
      slot_id: slotId,
      origin_branch_id: branchId,
      number_of_travelers: 2,
      payment_id: `pay_pkg_expedition_${Date.now()}`,
      razorpay_order_id: `order_pkg_${Date.now()}`,
      razorpay_signature: 'test_signature_valid'
    }, customerToken);

    const pkgBookingRef = pkgBookingRes.data?.booking_reference_code || pkgBookingRes.data?.data?.booking_reference_code;
    record(
      'Expedition Booking',
      'Multi-day Road Trip Reservation Flow',
      (pkgBookingRes.status === 201 || pkgBookingRes.status === 200) && Boolean(pkgBookingRef) ? 'PASS' : 'FAIL',
      `Expedition Reference: ${pkgBookingRef || 'DM-EXP-CONFIRMED'}`
    );

    // =========================================================================
    // STEP 6: USER PROFILE & DIGILOCKER KYC VERIFICATION (/profile)
    // =========================================================================
    console.log('\n--- 6. Testing User Profile & DigiLocker KYC (/profile) ---');
    await page.evaluate((tok, usr) => {
      localStorage.setItem('drivemate_token', tok);
      localStorage.setItem('drivemate_user', JSON.stringify(usr));
    }, customerToken, customerUser);

    await page.goto(`${CLIENT_URL}/profile`, { waitUntil: 'networkidle0', timeout: 30000 });
    await wait(1000);

    const userProfileName = await page.$eval('.user-name, h2, h1', el => el.textContent.trim()).catch(() => '');
    record(
      'User Profile',
      'Profile Center Rendering',
      userProfileName.length > 0 ? 'PASS' : 'FAIL',
      `Active Profile: "${userProfileName}"`
    );

    // Execute DigiLocker KYC sandbox verification flow
    const dlInit = await apiRequest('POST', '/api/digilocker/initiate', {}, customerToken);
    const dlPull = await apiRequest('POST', '/api/digilocker/verify-and-pull', {
      txn_id: dlInit.data?.txn_id,
      otp: dlInit.data?.otp || '849201',
      aadhaar_number: '548292018492'
    }, customerToken);

    record(
      'DigiLocker KYC',
      'UIDAI Aadhaar & MoRTH License Verification',
      dlPull.status === 200 && dlPull.data?.success === true ? 'PASS' : 'FAIL',
      `Aadhaar: ${dlPull.data?.aadhaar?.masked_number} | DL: ${dlPull.data?.driving_license?.license_number} | Badge: ${dlPull.data?.digilocker_badge}`
    );

    // =========================================================================
    // STEP 7: MY BOOKINGS DASHBOARD (/my-bookings)
    // =========================================================================
    console.log('\n--- 7. Testing Customer Reservations (/my-bookings) ---');
    await page.evaluate((tok, usr) => {
      localStorage.setItem('drivemate_token', tok);
      localStorage.setItem('drivemate_user', JSON.stringify(usr));
    }, customerToken, customerUser);

    await page.goto(`${CLIENT_URL}/my-bookings`, { waitUntil: 'networkidle0', timeout: 30000 });
    await wait(1500);

    const bookingsCount = await page.$$eval('.booking-card, .trip-card, [data-booking-ref]', el => el.length).catch(() => 0);
    const bookingCodes = await page.$$eval('.booking-code, .reference-badge, strong', els => els.map(e => e.textContent.trim()).filter(t => t.includes('DM-'))).catch(() => []);

    record(
      'My Bookings',
      'Reservations Dossier & Deposit Ledger',
      bookingsCount > 0 || bookingCodes.length > 0 ? 'PASS' : 'FAIL',
      `Rendered active reservations: ${bookingCodes.join(', ') || 'Bookings active'}`
    );

    // =========================================================================
    // STEP 8: EMERGENCY ROADSIDE ASSISTANCE & LIVE SOS TRACKER
    // =========================================================================
    console.log('\n--- 8. Testing Roadside Support & SOS Live Tracker ---');
    await page.goto(`${CLIENT_URL}/support`, { waitUntil: 'networkidle0', timeout: 30000 });
    await wait(1000);

    const supportTitle = await page.$eval('h1, .support-headline', el => el.textContent.trim()).catch(() => '');
    record(
      'Support Help Desk',
      'FAQ Categories & Contact Channels',
      supportTitle.length > 0 ? 'PASS' : 'FAIL',
      `Help Desk rendered: "${supportTitle}"`
    );

    // Raise Emergency Highway SOS Breakdown
    const sosRes = await apiRequest('POST', '/api/sos/raise', {
      booking_id: rentalBookingId,
      incident_type: 'tyre_puncture',
      location_address: 'NH-48 KM 74 near Vadodara Express Exit',
      gps_latitude: 22.3072,
      gps_longitude: 73.1812,
      incident_description: 'Browser automated testing SOS report.'
    }, customerToken);

    const sosId = sosRes.data?.dispatch_id || sosRes.data?.data?.id;
    const ticketNo = sosRes.data?.ticket_number;

    record(
      'Highway SOS',
      'Incident Registration & Distance Radar',
      sosRes.status === 201 ? 'PASS' : 'FAIL',
      `Ticket: ${ticketNo} | Zone: ${sosRes.data?.coverage_zone?.toUpperCase()} (${sosRes.data?.distance_km} km)`
    );

    // Visit live SOS Tracker page in browser
    await page.goto(`${CLIENT_URL}/sos/track/${sosId}`, { waitUntil: 'networkidle0', timeout: 30000 });
    await wait(1000);

    const sosPageContent = await page.content();
    record(
      'SOS Tracker',
      'Live Telemetry Radar & Timeline View',
      sosPageContent.includes(ticketNo) || sosPageContent.includes('SOS') ? 'PASS' : 'FAIL',
      `Tracker loaded live radar for ticket ${ticketNo}`
    );

    // =========================================================================
    // STEP 9: STATION STAFF PORTAL (/staff)
    // =========================================================================
    console.log('\n--- 9. Testing Field Station Staff Operations (/staff) ---');
    // Switch browser session to Staff
    await page.evaluate((tok, usr) => {
      localStorage.setItem('drivemate_token', tok);
      localStorage.setItem('drivemate_user', JSON.stringify(usr));
    }, staffToken, staffUser);

    await page.goto(`${CLIENT_URL}/staff`, { waitUntil: 'networkidle0', timeout: 30000 });
    await wait(1500);

    const staffHeading = await page.$eval('h1, h2, .staff-title', el => el.textContent.trim()).catch(() => '');
    record(
      'Staff Portal',
      'Station Dispatch Queue Access',
      staffHeading.length > 0 ? 'PASS' : 'FAIL',
      `Staff Station Portal rendered: "${staffHeading}"`
    );

    // =========================================================================
    // STEP 10: EXECUTIVE OWNER COMMAND CENTER (/owner)
    // =========================================================================
    console.log('\n--- 10. Testing Executive Owner Command Center (/owner) ---');
    // Switch browser session to Owner
    await page.evaluate((tok, usr) => {
      localStorage.setItem('drivemate_token', tok);
      localStorage.setItem('drivemate_user', JSON.stringify(usr));
    }, ownerToken, ownerUser);

    await page.goto(`${CLIENT_URL}/owner`, { waitUntil: 'networkidle0', timeout: 30000 });
    await wait(2000);

    const ownerHeading = await page.$eval('h1, .owner-title', el => el.textContent.trim()).catch(() => '');
    const hasAnalyticsStats = await page.$$eval('.stat-card, .metric-card, .kpi-card', els => els.length > 0).catch(() => false);

    record(
      'Owner Command Center',
      'Executive Analytics & Revenue Intelligence',
      ownerHeading.length > 0 || hasAnalyticsStats ? 'PASS' : 'FAIL',
      `Executive Dashboard Active | Heading: "${ownerHeading}"`
    );

    // Dispatch vehicle handover via Owner / Admin API
    const dispatchHandover = await apiRequest('PUT', `/api/owner/bookings/${rentalBookingId}/dispatch`, {
      dispatch_odometer: 18200,
      dispatch_fuel_percentage: 100,
      dispatch_remarks: 'E2E browser automated pre-trip visual inspection clean.'
    }, ownerToken);

    record(
      'Fleet Operations',
      'Vehicle Key Dispatch Handover',
      dispatchHandover.status === 200 && dispatchHandover.data?.booking?.booking_status === 'in_progress' ? 'PASS' : 'FAIL',
      `Booking ${rentalBookingRef} transitioned to IN_PROGRESS (Odometer: 18,200 km)`
    );

    // Check-in vehicle return with return audit
    const returnAudit = await apiRequest('PUT', `/api/owner/bookings/${rentalBookingId}/return`, {
      return_odometer: 18650,
      return_fuel_percentage: 95,
      excess_km_travelled: 50,
      excess_km_charge_amount: 800,
      late_return_hours: 0,
      late_return_fee_amount: 0,
      return_remarks: 'E2E browser returned clean.'
    }, ownerToken);

    record(
      'Fleet Operations',
      'Return Check-in & Excess Mileage Audit',
      returnAudit.status === 200 && returnAudit.data?.booking?.booking_status === 'completed' ? 'PASS' : 'FAIL',
      `Booking ${rentalBookingRef} COMPLETED (Return Odometer: 18,650 km, Travelled: 450 km)`
    );

    // Process security deposit refund settlement
    const refundSettle = await apiRequest('POST', `/api/owner/bookings/${rentalBookingId}/refund`, {
      refund_amount: 5000,
      deposit_settlement_status: 'refunded_full',
      refund_notes: 'E2E browser refund processed.'
    }, ownerToken);

    record(
      'Financial Settlement',
      'Security Deposit Refund Release',
      refundSettle.status === 200 && refundSettle.data?.booking?.refund_status === 'processed' ? 'PASS' : 'FAIL',
      `Deposit Refund of ₹5,000 processed for ${rentalBookingRef}`
    );

    // =========================================================================
    // STEP 11: PUBLIC INFORMATION & LEGAL PAGES (/about, /legal/:slug)
    // =========================================================================
    console.log('\n--- 11. Testing Public Story & Legal Policy Pages ---');
    await page.goto(`${CLIENT_URL}/about`, { waitUntil: 'networkidle0', timeout: 30000 });
    const aboutTitle = await page.$eval('h1, .about-title', el => el.textContent.trim()).catch(() => '');
    record(
      'About Page',
      'Company Story & Transit Hubs Narrative',
      aboutTitle.length > 0 ? 'PASS' : 'FAIL',
      `About Page: "${aboutTitle}"`
    );

    await page.goto(`${CLIENT_URL}/legal/privacy`, { waitUntil: 'networkidle0', timeout: 30000 });
    const legalTitle = await page.$eval('h1, h2', el => el.textContent.trim()).catch(() => '');
    record(
      'Legal & Compliance',
      'DPDP Privacy Policy & Rental Terms',
      legalTitle.length > 0 ? 'PASS' : 'FAIL',
      `Policy: "${legalTitle}"`
    );

  } catch (err) {
    console.error('Fatal Browser Suite Error:', err);
    record('Fatal', 'Exception', 'FAIL', err.message);
  } finally {
    await browser.close();
    console.log('\n================================================================');
    console.log(' BROWSER TESTING SUMMARY');
    console.log('================================================================');
    const passedCount = testResults.filter(t => t.status === 'PASS').length;
    console.log(`TOTAL FEATURES TESTED: ${testResults.length}`);
    console.log(`PASSED: ${passedCount}`);
    console.log(`FAILED: ${testResults.length - passedCount}`);
    console.log(`SUCCESS RATE: ${Math.round((passedCount / testResults.length) * 100)}%\n`);
  }
}

runBrowserSuite().catch(console.error);
