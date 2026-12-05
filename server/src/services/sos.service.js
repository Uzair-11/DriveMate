const mongoose = require('mongoose');

const STANDARD_RADIUS_KM = 50;
const BUFFER_RADIUS_KM = 60;

function buildDispatchQuery(identifier) {
  if (!identifier) return { id: null };
  const conditions = [{ id: identifier }, { ticket_number: identifier }];
  if (mongoose.isValidObjectId(identifier)) {
    conditions.push({ _id: identifier });
  }
  return { $or: conditions };
}

function calculateDistanceKm(lat1, lon1, lat2, lon2) {
  if (lat1 == null || lon1 == null || lat2 == null || lon2 == null) return null;
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

function classifyCoverageZone({ gpsLatitude, gpsLongitude, branches = [] }) {
  const lat = Number(gpsLatitude);
  const lng = Number(gpsLongitude);
  const hasValidGps = gpsLatitude != null && gpsLongitude != null &&
    !isNaN(lat) && !isNaN(lng) && lat !== 0 && lng !== 0;

  let designatedBranch = null;
  let minDistance = null;

  if (hasValidGps && branches.length > 0) {
    for (const b of branches) {
      if (b.latitude != null && b.longitude != null) {
        const dist = calculateDistanceKm(lat, lng, b.latitude, b.longitude);
        if (dist != null && (minDistance == null || dist < minDistance)) {
          minDistance = dist;
          designatedBranch = b;
        }
      }
    }
  }

  let coverageZone = 'manual_verification';
  let initialCaseStatus = 'review_pending';
  let zoneMessage = 'GPS coordinates unavailable. Request routed for immediate manual location verification by operations.';

  if (hasValidGps && minDistance != null) {
    const branchName = designatedBranch ? designatedBranch.branch_name : 'Nearest Hub';
    if (minDistance <= STANDARD_RADIUS_KM) {
      coverageZone = 'standard';
      initialCaseStatus = 'location_verified';
      zoneMessage = `Within Standard Assistance Coverage (${minDistance} km from ${branchName}). Replacement dispatch initiated.`;
    } else if (minDistance <= BUFFER_RADIUS_KM) {
      coverageZone = 'buffer';
      initialCaseStatus = 'review_pending';
      zoneMessage = `Buffer Zone (${minDistance} km from ${branchName}). Case submitted for operational feasibility & staff review.`;
    } else {
      coverageZone = 'out_of_range';
      initialCaseStatus = 'refund_pending';
      zoneMessage = `Outside Standard Assistance Coverage (${minDistance} km from ${branchName}). Out-of-range resolution & refund policy applies.`;
    }
  } else {
    minDistance = 0;
  }

  return {
    hasValidGps,
    lat,
    lng,
    minDistance,
    designatedBranch,
    coverageZone,
    initialCaseStatus,
    zoneMessage
  };
}

function isStaffAssignedToDispatch(user, dispatch) {
  if (!user || user.role !== 'staff') return true;
  const assignedId = dispatch?.replacement_details?.assigned_employee_id
    ? String(dispatch.replacement_details.assigned_employee_id)
    : null;
  const verifiedStaffIds = [
    user.id ? String(user.id) : null,
    user._id ? String(user._id) : null
  ].filter(Boolean);
  return Boolean(assignedId && verifiedStaffIds.includes(assignedId));
}

module.exports = {
  STANDARD_RADIUS_KM,
  BUFFER_RADIUS_KM,
  buildDispatchQuery,
  calculateDistanceKm,
  classifyCoverageZone,
  isStaffAssignedToDispatch
};
