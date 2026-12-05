const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const {
  User,
  DrivingLicense,
  UserDocument,
  UserEmergencyContact,
  UserSession,
  UserVerificationToken,
  PackageBooking,
  Package,
  Branch
} = require('../../models');
const { signLicenseOrDocumentRecord } = require('../../config/imagekit');

const ADMIN_ASSIGNABLE_ROLES = ['customer', 'staff'];
const ALL_ROLES = ['customer', 'staff', 'admin', 'owner'];

function canAssignRole(callerRole, requestedRole) {
  if (!requestedRole) return true;
  if (!ALL_ROLES.includes(requestedRole)) return false;
  if (callerRole === 'owner') return true;
  return ADMIN_ASSIGNABLE_ROLES.includes(requestedRole);
}

function canManageTargetUser(callerRole, targetRole) {
  if (callerRole === 'owner') return true;
  return ADMIN_ASSIGNABLE_ROLES.includes(targetRole);
}

exports.getCustomers = async (req, res) => {
  try {
    const customers = await User.find().sort({ created_at: -1 }).lean();
    const userIds = customers.map(c => c.id).filter(Boolean);

    const [licenses, documents] = await Promise.all([
      DrivingLicense.find({ user_id: { $in: userIds } }).lean(),
      UserDocument.find({ user_id: { $in: userIds } }).lean()
    ]);

    const enrichedCustomers = customers.map(c => ({
      ...c,
      driving_license: signLicenseOrDocumentRecord(licenses.find(l => l.user_id === c.id) || null),
      documents: (documents.filter(d => d.user_id === c.id) || []).map(d => signLicenseOrDocumentRecord(d))
    }));

    return res.status(200).json({ success: true, count: enrichedCustomers.length, customers: enrichedCustomers });
  } catch (error) {
    console.error('[OwnerController] getCustomers error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve customers.' });
  }
};

exports.getUserById = async (req, res) => {
  try {
    const { id } = req.params;
    const user = await User.findOne({ id }).select('-password_hash -salt').lean() ||
      await User.findById(id).select('-password_hash -salt').lean().catch(() => null);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const [license, documents, emergencyContact, bookings] = await Promise.all([
      DrivingLicense.findOne({ user_id: user.id }).lean(),
      UserDocument.find({ user_id: user.id }).lean(),
      UserEmergencyContact.findOne({ user_id: user.id }).lean(),
      PackageBooking.find({ user_id: user.id }).sort({ created_at: -1 }).lean()
    ]);

    const pkgIds = bookings.map(b => b.package_id).filter(Boolean);
    const packages = await Package.find({ id: { $in: pkgIds } }).select('id title destination_region').lean();
    const enrichedBookings = bookings.map(b => ({
      ...b,
      package: packages.find(p => p.id === b.package_id) || null
    }));

    let assignedBranch = null;
    if (user.assigned_branch_id) {
      assignedBranch = await Branch.findOne({ id: user.assigned_branch_id }).lean();
    }

    return res.status(200).json({
      success: true,
      user: {
        ...user,
        assigned_branch: assignedBranch,
        driving_license: signLicenseOrDocumentRecord(license),
        documents: (documents || []).map(d => signLicenseOrDocumentRecord(d)),
        emergency_contact: emergencyContact,
        bookings: enrichedBookings,
        total_bookings: bookings.length,
        active_bookings: bookings.filter(b => b.booking_status === 'confirmed' || b.booking_status === 'in_progress').length
      }
    });
  } catch (error) {
    console.error('[OwnerController] getUserById error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve user profile.' });
  }
};

exports.updateCustomerKyc = async (req, res) => {
  try {
    const { id } = req.params;
    const { kyc_status, account_status, rejection_reason } = req.body;

    const targetUser = await User.findOne({ id });
    if (!targetUser) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    if (!canManageTargetUser(req.user?.role, targetUser.role)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: Only an Executive Owner can modify Admin or Owner accounts.'
      });
    }

    const updateObj = {};
    if (kyc_status) {
      updateObj.kyc_status = kyc_status;
      if (kyc_status === 'rejected') {
        updateObj.kyc_rejection_reason = rejection_reason || 'Submitted documents did not meet regulatory standards.';
      } else if (kyc_status === 'verified') {
        updateObj.kyc_rejection_reason = null;
      }
    }
    if (account_status) updateObj.account_status = account_status;

    const user = await User.findOneAndUpdate({ id }, { $set: updateObj }, { new: true });

    if (kyc_status) {
      const docUpdate = { verification_status: kyc_status };
      if (kyc_status === 'rejected') {
        docUpdate.rejection_reason = rejection_reason || 'Document verification failed.';
      } else if (kyc_status === 'verified') {
        docUpdate.rejection_reason = null;
      }
      await Promise.all([
        DrivingLicense.updateMany({ user_id: id }, { $set: docUpdate }),
        UserDocument.updateMany({ user_id: id }, { $set: docUpdate })
      ]);
    }

    return res.status(200).json({
      success: true,
      message: kyc_status
        ? `Customer KYC successfully updated to ${kyc_status.toUpperCase()}.`
        : 'User account updated successfully.',
      user
    });
  } catch (error) {
    console.error('[OwnerController] updateCustomerKyc error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update customer status.' });
  }
};

exports.createUser = async (req, res) => {
  try {
    const callerRole = req.user?.role;
    const {
      first_name,
      last_name,
      email,
      phone_number,
      password,
      role = 'customer',
      account_status = 'active',
      kyc_status = 'pending',
      assigned_branch_id
    } = req.body;

    if (!first_name || !last_name || !email || !password) {
      return res.status(400).json({
        success: false,
        message: 'First name, last name, email, and password are required.'
      });
    }

    if (String(password).length < 8) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 8 characters long.'
      });
    }

    if (!ALL_ROLES.includes(role)) {
      return res.status(400).json({ success: false, message: 'Invalid account role.' });
    }

    if (!canAssignRole(callerRole, role)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: Only an Executive Owner can create Admin or Owner accounts.'
      });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      return res.status(409).json({
        success: false,
        message: 'An account with this email address already exists.'
      });
    }

    const password_hash = await bcrypt.hash(password, 10);
    const userId = crypto.randomUUID();

    let finalAssignedBranchId = null;
    if (assigned_branch_id && typeof assigned_branch_id === 'string' && assigned_branch_id.trim() !== '') {
      const branchExists = await Branch.findOne({ id: assigned_branch_id.trim(), is_active: true });
      if (!branchExists) {
        return res.status(400).json({
          success: false,
          message: 'Selected transit hub is invalid or inactive.'
        });
      }
      finalAssignedBranchId = branchExists.id;
    }

    const newUser = await User.create({
      id: userId,
      first_name: first_name.trim(),
      last_name: last_name.trim(),
      email: normalizedEmail,
      phone_number: phone_number ? phone_number.trim() : null,
      password_hash,
      role,
      account_status,
      kyc_status,
      assigned_branch_id: finalAssignedBranchId,
      is_email_verified: true,
      country: 'India'
    });

    const sanitized = newUser.toObject();
    delete sanitized.password_hash;
    delete sanitized._id;
    delete sanitized.__v;

    return res.status(201).json({
      success: true,
      message: `User account created successfully with role [${role.toUpperCase()}].`,
      user: sanitized
    });
  } catch (error) {
    console.error('[OwnerController] createUser error:', error);
    return res.status(500).json({ success: false, message: 'Failed to create user account.' });
  }
};

exports.updateUser = async (req, res) => {
  try {
    const callerRole = req.user?.role;
    const { id } = req.params;
    const {
      first_name,
      last_name,
      email,
      phone_number,
      role,
      account_status,
      kyc_status,
      assigned_branch_id
    } = req.body;

    const user = await User.findOne({ id });
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    if (!canManageTargetUser(callerRole, user.role)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: Only an Executive Owner can modify Admin or Owner accounts.'
      });
    }

    if (role !== undefined && role !== user.role) {
      if (!ALL_ROLES.includes(role)) {
        return res.status(400).json({ success: false, message: 'Invalid account role.' });
      }
      if (!canAssignRole(callerRole, role)) {
        return res.status(403).json({
          success: false,
          message: 'Access denied: Only an Executive Owner can assign Admin or Owner roles.'
        });
      }
    }

    if (req.user.id === id && role && role !== 'owner') {
      return res.status(400).json({
        success: false,
        message: 'Executive Security Protection: You cannot remove your own Owner role.'
      });
    }

    const updateObj = {};
    if (first_name) updateObj.first_name = first_name.trim();
    if (last_name) updateObj.last_name = last_name.trim();
    if (phone_number !== undefined) updateObj.phone_number = phone_number ? phone_number.trim() : null;
    if (role && canAssignRole(callerRole, role)) updateObj.role = role;
    if (account_status) updateObj.account_status = account_status;
    if (kyc_status) updateObj.kyc_status = kyc_status;

    const effectiveRole = role && canAssignRole(callerRole, role) ? role : user.role;
    if (effectiveRole !== 'staff') {
      updateObj.assigned_branch_id = null;
    } else if (assigned_branch_id !== undefined) {
      if (assigned_branch_id) {
        const branchExists = await Branch.findOne({ id: assigned_branch_id, is_active: true });
        if (!branchExists) {
          return res.status(400).json({
            success: false,
            message: 'Invalid or inactive transit branch selected.'
          });
        }
        updateObj.assigned_branch_id = assigned_branch_id;
      } else {
        updateObj.assigned_branch_id = null;
      }
    }

    if (email) {
      const normalizedEmail = email.toLowerCase().trim();
      if (normalizedEmail !== user.email) {
        const emailExists = await User.findOne({ email: normalizedEmail, id: { $ne: id } });
        if (emailExists) {
          return res.status(409).json({ success: false, message: 'Email address already in use by another user.' });
        }
        updateObj.email = normalizedEmail;
      }
    }

    const updatedUser = await User.findOneAndUpdate({ id }, { $set: updateObj }, { new: true });

    if (kyc_status) {
      await Promise.all([
        DrivingLicense.updateMany({ user_id: id }, { $set: { verification_status: kyc_status } }),
        UserDocument.updateMany({ user_id: id }, { $set: { verification_status: kyc_status } })
      ]);
    }

    const sanitized = updatedUser.toObject();
    delete sanitized.password_hash;
    delete sanitized._id;
    delete sanitized.__v;

    return res.status(200).json({
      success: true,
      message: 'User profile updated successfully.',
      user: sanitized
    });
  } catch (error) {
    console.error('[OwnerController] updateUser error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update user profile.' });
  }
};

exports.updateUserStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { account_status } = req.body;

    if (!['active', 'suspended', 'blocked', 'deleted'].includes(account_status)) {
      return res.status(400).json({ success: false, message: 'Invalid account status.' });
    }

    const targetUser = await User.findOne({ id });
    if (!targetUser) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    if (!canManageTargetUser(req.user?.role, targetUser.role)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: Only an Executive Owner can change status on Admin or Owner accounts.'
      });
    }

    if (req.user.id === id && account_status !== 'active') {
      return res.status(400).json({
        success: false,
        message: 'Executive Security Protection: You cannot suspend or block your own Owner account.'
      });
    }

    const user = await User.findOneAndUpdate({ id }, { $set: { account_status } }, { new: true });

    if (account_status !== 'active') {
      await UserSession.updateMany({ user_id: id, revoked_at: null }, { $set: { revoked_at: new Date() } });
    }

    return res.status(200).json({
      success: true,
      message: `Account status updated to ${account_status.toUpperCase()}.`,
      user
    });
  } catch (error) {
    console.error('[OwnerController] updateUserStatus error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update account status.' });
  }
};

exports.updateUserRole = async (req, res) => {
  try {
    if (req.user?.role !== 'owner') {
      return res.status(403).json({
        success: false,
        message: 'Executive Security Protection: Only an Owner can change account roles.'
      });
    }

    const { id } = req.params;
    const { role, assigned_branch_id } = req.body;

    if (!ALL_ROLES.includes(role)) {
      return res.status(400).json({ success: false, message: 'Invalid account role.' });
    }

    let targetUser = await User.findOne({ id });
    if (!targetUser && mongoose.Types.ObjectId.isValid(id) && typeof User.findById === 'function') {
      targetUser = await User.findById(id).catch(() => null);
    }
    if (!targetUser) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const targetId = targetUser.id || id;
    if (req.user.id === targetId && role !== 'owner') {
      return res.status(400).json({
        success: false,
        message: 'Executive Security Protection: You cannot demote yourself from the Owner role.'
      });
    }

    const updateSet = { role };
    if (role !== 'staff') {
      updateSet.assigned_branch_id = null;
    } else if (assigned_branch_id !== undefined) {
      const normalizedBranchId = typeof assigned_branch_id === 'string' ? assigned_branch_id.trim() : '';
      if (normalizedBranchId) {
        const branchExists = await Branch.findOne({ id: normalizedBranchId, is_active: true });
        if (!branchExists) {
          return res.status(400).json({
            success: false,
            message: 'Invalid or inactive transit branch selected.'
          });
        }
        updateSet.assigned_branch_id = branchExists.id;
      } else {
        updateSet.assigned_branch_id = null;
      }
    }

    const user = await User.findOneAndUpdate({ id: targetId }, { $set: updateSet }, { new: true });
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    if (targetUser.role !== role) {
      await UserSession.updateMany({ user_id: targetId, revoked_at: null }, { $set: { revoked_at: new Date() } });
    }

    const sanitizedUser = typeof user.toObject === 'function' ? user.toObject() : { ...user };
    delete sanitizedUser.password_hash;
    delete sanitizedUser.salt;
    delete sanitizedUser.__v;

    return res.status(200).json({
      success: true,
      message: `User role updated to ${role.toUpperCase()}.`,
      user: sanitizedUser
    });
  } catch (error) {
    console.error('[OwnerController] updateUserRole error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update user role.' });
  }
};

exports.resetUserPassword = async (req, res) => {
  try {
    const { id } = req.params;
    const { new_password } = req.body;

    const targetUser = await User.findOne({ id });
    if (!targetUser) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    if (!canManageTargetUser(req.user?.role, targetUser.role)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: Only an Executive Owner can reset Admin or Owner passwords.'
      });
    }

    if (new_password && String(new_password).trim().length > 0 && String(new_password).trim().length < 8) {
      return res.status(400).json({
        success: false,
        message: 'New password must be at least 8 characters long.'
      });
    }

    const generatedPassword = new_password && new_password.trim().length >= 8
      ? new_password.trim()
      : 'DM#' + crypto.randomBytes(4).toString('hex').toUpperCase() + '!';

    const password_hash = await bcrypt.hash(generatedPassword, 10);
    const user = await User.findOneAndUpdate({ id }, { $set: { password_hash } }, { new: true });

    await UserSession.updateMany({ user_id: id }, { $set: { revoked_at: new Date() } });

    return res.status(200).json({
      success: true,
      message: 'Password reset successfully.',
      temporary_password: generatedPassword,
      user_email: user.email
    });
  } catch (error) {
    console.error('[OwnerController] resetUserPassword error:', error);
    return res.status(500).json({ success: false, message: 'Failed to reset password.' });
  }
};

exports.deleteUser = async (req, res) => {
  try {
    if (req.user?.role !== 'owner') {
      return res.status(403).json({
        success: false,
        message: 'Executive Security Protection: Only an Owner can delete user accounts.'
      });
    }

    const { id } = req.params;
    if (req.user.id === id) {
      return res.status(400).json({
        success: false,
        message: 'Executive Security Protection: You cannot delete your own logged-in Owner account.'
      });
    }

    const user = await User.findOne({ id });
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const activeBooking = await PackageBooking.findOne({
      user_id: id,
      booking_status: { $in: ['confirmed', 'in_progress'] }
    });

    if (activeBooking) {
      return res.status(400).json({
        success: false,
        message: 'Cannot delete user: Active ongoing bookings exist under this account. Cancel or complete the bookings first.'
      });
    }

    await Promise.all([
      DrivingLicense.deleteMany({ user_id: id }),
      UserDocument.deleteMany({ user_id: id }),
      UserEmergencyContact.deleteMany({ user_id: id }),
      UserSession.deleteMany({ user_id: id }),
      UserVerificationToken.deleteMany({ user_id: id }),
      User.deleteOne({ id })
    ]);

    return res.status(200).json({
      success: true,
      message: `User account [${user.email}] and associated verification data deleted successfully.`
    });
  } catch (error) {
    console.error('[OwnerController] deleteUser error:', error);
    return res.status(500).json({ success: false, message: 'Failed to delete user account.' });
  }
};
