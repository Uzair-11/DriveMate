// 1. User Management Models (6)
const User = require('./user.model');
const UserEmergencyContact = require('./emergency-contact.model');
const UserDocument = require('./document.model');
const DrivingLicense = require('./driving-license.model');
const UserSession = require('./session.model');
const UserVerificationToken = require('./verification-token.model');

// 2. Vehicle & Fleet Management Models (9)
const VehicleCategory = require('./vehicle-category.model');
const VehicleModel = require('./vehicle-model.model');
const Vehicle = require('./vehicle.model');
const VehicleImage = require('./vehicle-image.model');
const VehicleFeature = require('./vehicle-feature.model');
const VehicleModelFeature = require('./vehicle-model-feature.model');
const VehicleInspection = require('./vehicle-inspection.model');
const InspectionMedia = require('./inspection-media.model');
const VehicleMaintenanceRecord = require('./vehicle-maintenance-record.model');

// 3. Branch, Road-Trip Package & Booking Models (10)
const Branch = require('./branch.model');
const Package = require('./package.model');
const PackageOriginBranch = require('./package-origin-branch.model');
const PackageItinerary = require('./package-itinerary.model');
const PackageEligibleVehicle = require('./package-eligible-vehicle.model');
const PackageMedia = require('./package-media.model');
const PackageDepartureSlot = require('./package-departure-slot.model');
const PackageBooking = require('./package-booking.model');
const PackageGearAddOn = require('./package-gear-add-on.model');
const PackageBookingAddOn = require('./package-booking-add-on.model');
const ProtectionPlan = require('./protection-plan.model');
const BranchAddOnStock = require('./branch-addon-stock.model');
const BookingProtection = require('./booking-protection.model');
const PricingAuditLog = require('./pricing-audit-log.model');
const BillingSetting = require('./billing-setting.model');
const FunnelEvent = require('./funnel-event.model');

// 4. Support, Help Desk, Roadside Assistance & FAQ Models (10)
const SupportTicketCategory = require('./support-ticket-category.model');
const SupportTicket = require('./support-ticket.model');
const SupportTicketMessage = require('./support-ticket-message.model');
const SupportMessageAttachment = require('./support-message-attachment.model');
const RoadsideEmergencyDispatch = require('./roadside-emergency-dispatch.model');
const SupportTicketFeedback = require('./support-ticket-feedback.model');
const SupportCannedResponse = require('./support-canned-response.model');
const FaqCategory = require('./faq-category.model');
const FaqArticle = require('./faq-article.model');
const NewsletterSubscriber = require('./newsletter.model');

module.exports = {
  // User Management
  User,
  UserEmergencyContact,
  UserDocument,
  DrivingLicense,
  UserSession,
  UserVerificationToken,

  // Vehicle & Fleet Management
  VehicleCategory,
  VehicleModel,
  Vehicle,
  VehicleImage,
  VehicleFeature,
  VehicleModelFeature,
  VehicleInspection,
  InspectionMedia,
  VehicleMaintenanceRecord,

  // Branch & Road-Trip Packages
  Branch,
  Package,
  PackageOriginBranch,
  PackageItinerary,
  PackageEligibleVehicle,
  PackageMedia,
  PackageDepartureSlot,
  PackageBooking,
  PackageGearAddOn,
  PackageBookingAddOn,
  ProtectionPlan,
  BranchAddOnStock,
  BookingProtection,
  PricingAuditLog,
  BillingSetting,
  FunnelEvent,

  // Support & Help Desk
  SupportTicketCategory,
  SupportTicket,
  SupportTicketMessage,
  SupportMessageAttachment,
  RoadsideEmergencyDispatch,
  SupportTicketFeedback,
  SupportCannedResponse,
  FaqCategory,
  FaqArticle,
  NewsletterSubscriber
};
