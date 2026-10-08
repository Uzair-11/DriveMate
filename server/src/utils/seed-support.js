const mongoose = require('mongoose');
const dotenv = require('dotenv');
const dns = require('dns');

dotenv.config({ path: require('path').resolve(__dirname, '../../.env') });

try {
  dns.setServers(['8.8.8.8', '8.8.4.4', '1.1.1.1']);
} catch (e) {}

const {
  SupportTicketCategory,
  SupportTicket,
  SupportTicketMessage,
  SupportMessageAttachment,
  RoadsideEmergencyDispatch,
  SupportTicketFeedback,
  SupportCannedResponse,
  FaqCategory,
  FaqArticle,
  User,
  Branch,
  Vehicle
} = require('../models');

const seedSupport = async () => {
  try {
    const mongoUri = process.env.MONGODB_URI;
    if (!mongoUri) {
      console.error('[SeedSupport] MONGODB_URI not defined in .env');
      process.exit(1);
    }

    console.log('[SeedSupport] Connecting to MongoDB...');
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 10000 });
    console.log('[SeedSupport] Connected to DB:', mongoose.connection.name);

    // 1. Clear Existing Support & FAQ Collections
    await Promise.all([
      SupportTicketCategory.deleteMany({}),
      SupportTicket.deleteMany({}),
      SupportTicketMessage.deleteMany({}),
      SupportMessageAttachment.deleteMany({}),
      RoadsideEmergencyDispatch.deleteMany({}),
      SupportTicketFeedback.deleteMany({}),
      SupportCannedResponse.deleteMany({}),
      FaqCategory.deleteMany({}),
      FaqArticle.deleteMany({})
    ]);
    console.log('[SeedSupport] Cleared existing support & FAQ collections.');

    // 2. Insert Support Ticket Categories
    const categories = await SupportTicketCategory.create([
      {
        name: 'Roadside Assistance & Breakdown',
        slug: 'roadside-assistance',
        description: 'Engine stall, flat tire, accident emergency, battery failure, or towing support on highway.',
        default_priority: 'urgent',
        is_active: true
      },
      {
        name: 'FASTag & Toll Plaza Clearance',
        slug: 'fastag-tolls',
        description: 'Toll plaza RFID scan issues, unauthorized deductions, FASTag balance and blacklist clearance.',
        default_priority: 'high',
        is_active: true
      },
      {
        name: 'Booking Changes & Extensions',
        slug: 'booking-reschedule',
        description: 'Trip extension, changing drop-off hub, vehicle upgrade, and itinerary modifications.',
        default_priority: 'medium',
        is_active: true
      },
      {
        name: 'KYC & Driving Licence Verification',
        slug: 'kyc-dl-verification',
        description: 'Aadhaar / DigiLocker verification, international driving permits, and DL status.',
        default_priority: 'medium',
        is_active: true
      },
      {
        name: 'Billing, Deposits & GST Invoices',
        slug: 'billing-deposit-refund',
        description: 'Security deposit refund queries, zero deposit waiver, GST tax invoices, and fuel rate dispute.',
        default_priority: 'high',
        is_active: true
      }
    ]);
    console.log(`[SeedSupport] Created ${categories.length} ticket categories.`);

    // 3. Insert FAQ Categories
    const faqCategories = await FaqCategory.create([
      {
        name: 'Rental Eligibility & Driving Rules',
        slug: 'rental-eligibility',
        display_order: 1,
        is_active: true
      },
      {
        name: 'FASTag & Interstate Border Travel',
        slug: 'fastag-interstate',
        display_order: 2,
        is_active: true
      },
      {
        name: 'Security Deposits & Transparent Billing',
        slug: 'deposits-billing',
        display_order: 3,
        is_active: true
      },
      {
        name: '24/7 Roadside Assistance & Emergencies',
        slug: 'roadside-emergency',
        display_order: 4,
        is_active: true
      },
      {
        name: 'Mountain Expeditions & High-Altitude Permits',
        slug: 'mountain-permits',
        display_order: 5,
        is_active: true
      }
    ]);
    console.log(`[SeedSupport] Created ${faqCategories.length} FAQ categories.`);

    // 4. Insert FAQ Articles
    await FaqArticle.create([
      // Category 1: Rental Eligibility
      {
        faq_category_id: faqCategories[0].id,
        question: 'What documents are mandatory to rent a self-drive vehicle in India?',
        answer: 'You must provide: (1) Original Indian Driving Licence (LMV for cars, MCWG for motorcycles) with at least 1 year of validity, (2) Aadhaar Card or Passport for KYC address verification. International travelers can present a valid International Driving Permit (IDP) along with their passport.',
        slug: 'mandatory-documents-self-drive-india',
        view_count: 142,
        is_published: true
      },
      {
        faq_category_id: faqCategories[0].id,
        question: 'What is the minimum age requirement to rent with DriveMate?',
        answer: 'The primary driver must be at least 21 years old for standard hatchbacks and compact SUVs, and 23 years old for premium 4x4 SUVs (such as Mahindra Thar 4x4 and Toyota Fortuner 4x4).',
        slug: 'minimum-age-requirement',
        view_count: 98,
        is_published: true
      },
      {
        faq_category_id: faqCategories[0].id,
        question: 'What is DriveMate’s fuel policy?',
        answer: 'We operate on a Full-to-Full fuel policy. Every vehicle is handed over with a full tank of fuel. You simply return the vehicle with a full tank. If returned with less fuel, local market fuel rates + a nominal refueling service fee apply.',
        slug: 'fuel-policy-full-to-full',
        view_count: 85,
        is_published: true
      },

      // Category 2: FASTag & Interstate Travel
      {
        faq_category_id: faqCategories[1].id,
        question: 'How does FASTag toll deduction work on National Expressways?',
        answer: 'All DriveMate fleet vehicles come equipped with an active, pre-loaded Commercial FASTag RFID tag. You cruise seamlessly through dedicated FASTag lanes on all National and State Expressways. Toll amounts are charged with zero markup or included in select unlimited packages.',
        slug: 'fastag-expressway-toll-rules',
        view_count: 210,
        is_published: true
      },
      {
        faq_category_id: faqCategories[1].id,
        question: 'Can I drive across Indian state borders (e.g. Maharashtra to Goa, Delhi to Himachal)?',
        answer: 'Yes! All DriveMate vehicles carry valid All-India Tourist Permits (AITP) and commercial fitness certificates. You can freely cross interstate borders without stopping for individual commercial border tax payments.',
        slug: 'interstate-border-crossing-aitp',
        view_count: 188,
        is_published: true
      },

      // Category 3: Security Deposits & Billing
      {
        faq_category_id: faqCategories[2].id,
        question: 'What is DriveMate’s ₹0 Zero Security Deposit option?',
        answer: 'Drivers with verified DigiLocker KYC and an active credit card or pre-approved profile can opt for our ₹0 Zero Security Deposit waiver. No money is blocked or held on your card during your trip.',
        slug: 'zero-security-deposit-explained',
        view_count: 320,
        is_published: true
      },
      {
        faq_category_id: faqCategories[2].id,
        question: 'How quickly are refundable security deposits processed after returning the car?',
        answer: 'Standard refundable security deposits are initiated immediately upon vehicle check-in and post-trip digital inspection. Funds are credited back to your original payment method within 24 to 48 banking hours.',
        slug: 'deposit-refund-timeline',
        view_count: 275,
        is_published: true
      },

      // Category 4: Roadside Assistance
      {
        faq_category_id: faqCategories[3].id,
        question: 'What should I do if the vehicle breaks down or gets a flat tire on the highway?',
        answer: 'Pull safely to the hard shoulder, turn on hazard lights, and immediately tap the "Roadside Emergency SOS" button in your DriveMate app or call our 24x7 highway dispatch line at +91 9820011001. A trained mechanic or replacement vehicle will be dispatched from the nearest branch within 45-60 minutes.',
        slug: 'highway-breakdown-emergency-protocol',
        view_count: 195,
        is_published: true
      },
      {
        faq_category_id: faqCategories[3].id,
        question: 'What is the speed limit policy on rental vehicles?',
        answer: 'Per Ministry of Road Transport and Highways (MoRTH) regulations, commercial self-drive vehicles in India are fitted with speed governors calibrated to statutory highway limits (80 km/h or 120 km/h on designated access-controlled expressways).',
        slug: 'speed-governor-limits-india',
        view_count: 130,
        is_published: true
      },

      // Category 5: Mountain Expeditions
      {
        faq_category_id: faqCategories[4].id,
        question: 'Are Inner Line Permits (ILP) included for Ladakh, Nubra Valley, and Pangong Tso?',
        answer: 'Yes! When you book our curated "Manali to Leh Himalayan Odyssey" road trip package, all LAHDC Inner Line Permits, environmental fees, and wildlife sanctuary passes for Nubra Valley, Hunder, and Pangong Tso are pre-processed and included.',
        slug: 'inner-line-permits-ladakh-himalayas',
        view_count: 164,
        is_published: true
      }
    ]);
    console.log('[SeedSupport] Created 10 comprehensive FAQ articles.');

    // 5. Insert Canned Responses for Support Staff
    await SupportCannedResponse.create([
      {
        title: 'FASTag Dispute Investigation',
        shortcut_key: 'fastag_dispute',
        category_id: categories[1].id,
        message_template: 'Namaste! We have reviewed your FASTag toll deduction log with the National Payments Corporation of India (NPCI) gateway. The disputed deduction at the toll plaza is being credited back to your account within 24 hours.',
        is_active: true
      },
      {
        title: 'Roadside SOS Mechanic Dispatched',
        shortcut_key: 'roadside_dispatched',
        category_id: categories[0].id,
        message_template: 'Our 24x7 Highway Emergency team has dispatched a certified technician from our nearest transit yard to your GPS location. Estimated arrival time: 40-50 minutes. Please stay safe with hazard lights activated.',
        is_active: true
      },
      {
        title: 'Security Deposit Refund Initiated',
        shortcut_key: 'deposit_refund_done',
        category_id: categories[4].id,
        message_template: 'Your vehicle checkout inspection has been approved with 5/5 cleanliness and zero damage. The refundable security deposit has been released to your original bank source (UTR provided).',
        is_active: true
      },
      {
        title: 'Interstate Border Tax Clarification',
        shortcut_key: 'border_tax_cleared',
        category_id: categories[1].id,
        message_template: 'Your vehicle is covered under a valid All India Tourist Permit (AITP). The digital permit documents are accessible in your DriveMate Profile -> Documents tab for presentation at any RTO checkpoint.',
        is_active: true
      }
    ]);
    console.log('[SeedSupport] Created canned responses.');

    // 6. Create Demo Support Ticket with Messages and Roadside Dispatch
    const user = await User.findOne();
    const branch = await Branch.findOne();
    const vehicle = await Vehicle.findOne();

    if (user && branch && vehicle) {
      const ticket = await SupportTicket.create({
        ticket_number: 'SUP-2026-000101',
        user_id: user.id,
        vehicle_id: vehicle.id,
        category_id: categories[0].id,
        subject: 'Flat tire on Mumbai-Pune Expressway near Lonavala Ghat',
        description: 'Rear right tire pressure dropped rapidly after Khandala exit. Parked safely near Amrutanjan bridge hard shoulder.',
        channel: 'web',
        priority: 'urgent',
        status: 'in_progress',
        created_at: new Date(Date.now() - 3600000) // 1 hour ago
      });

      // Customer Message
      const msg1 = await SupportTicketMessage.create({
        ticket_id: ticket.id,
        sender_user_id: user.id,
        sender_type: 'customer',
        message_body: 'Need urgent roadside assistance with tire replacement kit near Khandala Ghat on Mumbai-Pune Expressway.',
        is_internal_note: false,
        created_at: new Date(Date.now() - 3500000)
      });

      // Staff Internal Note (Staff only)
      await SupportTicketMessage.create({
        ticket_id: ticket.id,
        sender_user_id: user.id,
        sender_type: 'agent',
        message_body: 'Mechanic Ramesh from Pune Baner yard dispatched on emergency breakdown service vehicle.',
        is_internal_note: true,
        created_at: new Date(Date.now() - 3200000)
      });

      // Agent Reply to Customer
      await SupportTicketMessage.create({
        ticket_id: ticket.id,
        sender_user_id: user.id,
        sender_type: 'agent',
        message_body: 'Help is on the way! Our Pune highway patrol unit is 18 km away with an estimated arrival time of 25 minutes. Please keep your hazard lights active.',
        is_internal_note: false,
        created_at: new Date(Date.now() - 3000000)
      });

      // Roadside Emergency Dispatch Record
      await RoadsideEmergencyDispatch.create({
        ticket_id: ticket.id,
        vehicle_id: vehicle.id,
        reported_by_user_id: user.id,
        assigned_branch_id: branch.id,
        incident_type: 'flat_tire',
        gps_latitude: 18.7548,
        gps_longitude: 73.4072,
        location_description: 'Mumbai-Pune Expressway (KM 48), 2km after Khandala Ghat Toll Plaza',
        dispatch_status: 'mechanic_en_route',
        estimated_arrival_time: new Date(Date.now() + 1500000)
      });

      console.log('[SeedSupport] Created sample support ticket and active roadside emergency dispatch.');
    }

    console.log('[SeedSupport] ========================================');
    console.log('[SeedSupport] ALL 9 SUPPORT & FAQ TABLES SEEDED SUCCESSFULLY!');
    console.log('[SeedSupport] ========================================');
    process.exit(0);
  } catch (error) {
    console.error('[SeedSupport] Error seeding database:', error);
    process.exit(1);
  }
};

seedSupport();
