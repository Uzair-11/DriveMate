const {
  User,
  Vehicle,
  Package,
  PackageBooking,
  SupportTicket,
  RoadsideEmergencyDispatch
} = require('../../models');

exports.getAnalytics = async (req, res) => {
  try {
    const [
      totalVehicles,
      availableVehicles,
      rentedVehicles,
      maintenanceVehicles,
      totalUsers,
      verifiedKycUsers,
      pendingKycUsers,
      totalBookings,
      confirmedBookings,
      completedBookings,
      cancelledBookings,
      openTickets,
      activeDispatches,
      paidBookings,
      recentBookings
    ] = await Promise.all([
      Vehicle.countDocuments(),
      Vehicle.countDocuments({ operational_status: 'available' }),
      Vehicle.countDocuments({ operational_status: 'rented' }),
      Vehicle.countDocuments({ operational_status: 'maintenance' }),
      User.countDocuments(),
      User.countDocuments({ kyc_status: 'verified' }),
      User.countDocuments({ kyc_status: 'pending' }),
      PackageBooking.countDocuments(),
      PackageBooking.countDocuments({ booking_status: 'confirmed' }),
      PackageBooking.countDocuments({ booking_status: 'completed' }),
      PackageBooking.countDocuments({ booking_status: 'cancelled' }),
      SupportTicket.countDocuments({ status: { $in: ['open', 'in_progress'] } }),
      RoadsideEmergencyDispatch.countDocuments({ dispatch_status: { $ne: 'resolved' } }),
      PackageBooking.find({ payment_status: 'paid' }).select('total_package_amount').lean(),
      PackageBooking.find().sort({ created_at: -1 }).limit(8).lean()
    ]);

    const totalRevenue = paidBookings.reduce((sum, b) => sum + (b.total_package_amount || 0), 0);

    const userIds = recentBookings.map(b => b.user_id).filter(Boolean);
    const pkgIds = recentBookings.map(b => b.package_id).filter(Boolean);
    const [users, packages] = await Promise.all([
      User.find({ id: { $in: userIds } }).lean(),
      Package.find({ id: { $in: pkgIds } }).lean()
    ]);

    const enrichedRecent = recentBookings.map(b => ({
      ...b,
      user: users.find(u => u.id === b.user_id) || { first_name: 'Customer', last_name: '', email: 'user@drivemate.in' },
      package: packages.find(p => p.id === b.package_id) || { title: 'Expedition Road Trip' }
    }));

    return res.status(200).json({
      success: true,
      analytics: {
        financials: {
          total_revenue: totalRevenue,
          average_trip_value: totalBookings > 0 ? Math.round(totalRevenue / totalBookings) : 0
        },
        fleet: {
          total: totalVehicles,
          available: availableVehicles,
          rented: rentedVehicles,
          maintenance: maintenanceVehicles,
          operational_rate: totalVehicles > 0 ? Math.round(((availableVehicles + rentedVehicles) / totalVehicles) * 100) : 100
        },
        bookings: {
          total: totalBookings,
          confirmed: confirmedBookings,
          completed: completedBookings,
          cancelled: cancelledBookings
        },
        customers: {
          total: totalUsers,
          verified_kyc: verifiedKycUsers,
          pending_kyc: pendingKycUsers,
          kyc_rate: totalUsers > 0 ? Math.round((verifiedKycUsers / totalUsers) * 100) : 100
        },
        support: {
          open_tickets: openTickets,
          active_sos_dispatches: activeDispatches
        },
        recent_bookings: enrichedRecent
      }
    });
  } catch (error) {
    console.error('[OwnerController] getAnalytics error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve owner analytics.' });
  }
};
