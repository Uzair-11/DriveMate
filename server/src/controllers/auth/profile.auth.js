const crypto = require('crypto');
const {
  User,
  UserEmergencyContact,
  UserDocument,
  DrivingLicense,
  Branch
} = require('../../models');
const { validateIndianDrivingLicense } = require('../../services/dl-validator.service');
const {
  inMemoryStore,
  isMongoConnected,
  canUseInMemoryStore
} = require('../../services/token.service');
const {
  stripImageKitSignature,
  signLicenseOrDocumentRecord
} = require('../../config/imagekit');

function maskLicenseNumber(rawLicense) {
  const cleaned = String(rawLicense || '').replace(/\s+/g, '').toUpperCase();
  if (!cleaned) return null;
  if (cleaned.length <= 6) {
    return `${cleaned.slice(0, 2)}••••${cleaned.slice(-2)}`;
  }
  const head = cleaned.slice(0, 4);
  const tail = cleaned.slice(-4);
  return `${head}••••••${tail}`;
}

exports.getMe = async (req, res) => {
  try {
    const userId = req.user.id;
    let user = null;
    let license = null;
    let emergencyContacts = [];
    let documents = [];

    if (isMongoConnected()) {
      [user, license, emergencyContacts, documents] = await Promise.all([
        User.findOne({ id: userId }),
        DrivingLicense.findOne({ user_id: userId }),
        UserEmergencyContact.find({ user_id: userId }),
        UserDocument.find({ user_id: userId })
      ]);
    } else if (canUseInMemoryStore()) {
      user = inMemoryStore.users.get(userId) || req.user;
      license = Array.from(inMemoryStore.licenses.values()).find(l => l.user_id === userId) || null;
      emergencyContacts = Array.from(inMemoryStore.emergencyContacts.values()).filter(c => c.user_id === userId);
      documents = Array.from(inMemoryStore.documents.values()).filter(d => d.user_id === userId);
    } else {
      return res.status(503).json({ success: false, message: 'Database unavailable.' });
    }

    let assignedBranch = null;
    if (user && user.assigned_branch_id && isMongoConnected()) {
      assignedBranch = await Branch.findOne({ id: user.assigned_branch_id }).lean();
    }

    const userData = user ? (user.toObject ? user.toObject() : { ...user }) : null;
    if (userData) {
      delete userData.password_hash;
      delete userData._id;
      delete userData.__v;
      userData.assigned_branch = assignedBranch ? {
        id: assignedBranch.id,
        branch_name: assignedBranch.branch_name,
        branch_code: assignedBranch.branch_code,
        city: assignedBranch.city
      } : null;
    }

    const signedLicense = signLicenseOrDocumentRecord(license);
    const drivingLicenseMasked = signedLicense?.license_number
      ? maskLicenseNumber(signedLicense.license_number)
      : null;

    if (signedLicense && drivingLicenseMasked) {
      signedLicense.license_number_masked = drivingLicenseMasked;
    }

    return res.status(200).json({
      success: true,
      data: {
        user: userData,
        driving_license: signedLicense,
        driving_license_masked: drivingLicenseMasked,
        emergency_contacts: emergencyContacts,
        documents: (documents || []).map(d => signLicenseOrDocumentRecord(d))
      }
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error retrieving user profile.' });
  }
};

exports.updateProfile = async (req, res) => {
  try {
    const userId = req.user.id;
    const {
      first_name,
      last_name,
      phone_number,
      date_of_birth,
      street_address,
      city,
      state,
      postal_code,
      country
    } = req.body;

    const updates = {};
    if (first_name) updates.first_name = first_name.trim();
    if (last_name) updates.last_name = last_name.trim();
    if (phone_number !== undefined) updates.phone_number = phone_number ? phone_number.trim() : null;

    if (date_of_birth !== undefined && date_of_birth !== null && date_of_birth !== '') {
      const dob = new Date(date_of_birth);
      if (isNaN(dob.getTime())) {
        return res.status(400).json({ success: false, message: 'Invalid date of birth provided.' });
      }
      const today = new Date();
      let age = today.getFullYear() - dob.getFullYear();
      const monthDiff = today.getMonth() - dob.getMonth();
      if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < dob.getDate())) {
        age--;
      }

      if (age < 21) {
        return res.status(400).json({
          success: false,
          message: `Age Requirement Not Met: You are currently ${age} years old. Self-drive vehicle rentals across India require members to be at least 21 years of age under statutory motor vehicle insurance policy.`
        });
      }
      if (age > 100) {
        return res.status(400).json({ success: false, message: 'Please provide a valid date of birth.' });
      }
      updates.date_of_birth = dob;
    }

    if (street_address !== undefined) updates.street_address = street_address;
    if (city !== undefined) updates.city = city;
    if (state !== undefined) updates.state = state;
    if (postal_code !== undefined) updates.postal_code = postal_code;
    if (country !== undefined) updates.country = country;

    let updatedUser = null;
    if (isMongoConnected()) {
      updatedUser = await User.findOneAndUpdate({ id: userId }, updates, { new: true });
    } else if (canUseInMemoryStore()) {
      if (inMemoryStore.users.has(userId)) {
        const u = inMemoryStore.users.get(userId);
        Object.assign(u, updates, { updated_at: new Date() });
        updatedUser = u;
      }
    } else {
      return res.status(503).json({ success: false, message: 'Database unavailable.' });
    }

    return res.status(200).json({ success: true, message: 'Profile updated successfully!', user: updatedUser });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error updating profile details.' });
  }
};

exports.updateDrivingLicense = async (req, res) => {
  try {
    const userId = req.user.id;
    const {
      license_number,
      issuing_state,
      issuing_country,
      license_category,
      issue_date,
      expiry_date,
      front_image_url,
      back_image_url
    } = req.body;

    if (!license_number || !expiry_date) {
      return res.status(400).json({ success: false, message: 'License number and expiry date are required.' });
    }

    const dlVal = validateIndianDrivingLicense(license_number, expiry_date);
    if (!dlVal.valid) {
      return res.status(400).json({ success: false, message: dlVal.message });
    }

    const licensePayload = {
      license_number: dlVal.cleaned_number,
      issuing_state: dlVal.state_name || issuing_state || 'Maharashtra',
      issuing_country: issuing_country || 'India',
      license_category: license_category || 'LMV + MCWG',
      issue_date: issue_date ? new Date(issue_date) : null,
      expiry_date: new Date(expiry_date),
      front_image_url: front_image_url ? stripImageKitSignature(front_image_url) : null,
      back_image_url: back_image_url ? stripImageKitSignature(back_image_url) : null,
      verification_status: 'pending'
    };

    let license = null;
    if (isMongoConnected()) {
      license = await DrivingLicense.findOneAndUpdate(
        { user_id: userId },
        { ...licensePayload, user_id: userId, id: crypto.randomUUID(), verification_status: 'pending' },
        { new: true, upsert: true, setDefaultsOnInsert: true }
      );
      await User.findOneAndUpdate({ id: userId, kyc_status: 'rejected' }, { kyc_status: 'pending', kyc_rejection_reason: null });
    } else if (canUseInMemoryStore()) {
      const existing = Array.from(inMemoryStore.licenses.values()).find(l => l.user_id === userId);
      if (existing) {
        Object.assign(existing, licensePayload, { verification_status: 'pending', updated_at: new Date() });
        license = existing;
      } else {
        license = { id: crypto.randomUUID(), user_id: userId, ...licensePayload, created_at: new Date() };
        inMemoryStore.licenses.set(license.id, license);
      }
      if (inMemoryStore.users.has(userId) && inMemoryStore.users.get(userId).kyc_status === 'rejected') {
        inMemoryStore.users.get(userId).kyc_status = 'pending';
        inMemoryStore.users.get(userId).kyc_rejection_reason = null;
      }
    } else {
      return res.status(503).json({ success: false, message: 'Database unavailable.' });
    }

    return res.status(200).json({
      success: true,
      message: 'Driving licence details updated and submitted for verification!',
      license: signLicenseOrDocumentRecord(license)
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error updating driving licence.' });
  }
};

exports.restartKyc = async (req, res) => {
  try {
    const userId = req.user.id;
    if (isMongoConnected()) {
      const user = await User.findOneAndUpdate(
        { id: userId },
        { $set: { kyc_status: 'pending', kyc_rejection_reason: null } },
        { new: true }
      );
      await Promise.all([
        DrivingLicense.updateMany({ user_id: userId }, { $set: { verification_status: 'pending', rejection_reason: null } }),
        UserDocument.updateMany({ user_id: userId }, { $set: { verification_status: 'pending', rejection_reason: null } })
      ]);
      const license = await DrivingLicense.findOne({ user_id: userId });
      return res.status(200).json({
        success: true,
        message: 'KYC process restarted. You can now re-submit your Driving Licence and identity documents.',
        user,
        driving_license: signLicenseOrDocumentRecord(license)
      });
    }

    if (canUseInMemoryStore()) {
      if (inMemoryStore.users.has(userId)) {
        const u = inMemoryStore.users.get(userId);
        u.kyc_status = 'pending';
        u.kyc_rejection_reason = null;
      }
      return res.status(200).json({ success: true, message: 'KYC process restarted.' });
    }

    return res.status(503).json({ success: false, message: 'Database unavailable.' });
  } catch (error) {
    console.error('[DriveMate Auth] restartKyc error:', error);
    return res.status(500).json({ success: false, message: 'Failed to restart KYC process.' });
  }
};

exports.getEmergencyContacts = async (req, res) => {
  try {
    const userId = req.user.id;
    let emergencyContacts = [];
    if (isMongoConnected()) {
      emergencyContacts = await UserEmergencyContact.find({ user_id: userId }).sort({ created_at: -1 });
    } else if (canUseInMemoryStore()) {
      emergencyContacts = Array.from(inMemoryStore.emergencyContacts.values()).filter(c => c.user_id === userId);
    } else {
      return res.status(503).json({ success: false, message: 'Database unavailable.' });
    }
    return res.status(200).json({ success: true, count: emergencyContacts.length, emergency_contacts: emergencyContacts });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error retrieving emergency contacts.' });
  }
};

exports.addEmergencyContact = async (req, res) => {
  try {
    const userId = req.user.id;
    const { contact_name, relationship, phone_number } = req.body;
    if (!contact_name || !relationship || !phone_number) {
      return res.status(400).json({ success: false, message: 'Contact name, relationship, and phone number are required.' });
    }
    const contactData = {
      id: crypto.randomUUID(),
      user_id: userId,
      contact_name: contact_name.trim(),
      relationship: relationship.trim(),
      phone_number: phone_number.trim()
    };

    let contact = null;
    if (isMongoConnected()) {
      contact = await UserEmergencyContact.create(contactData);
    } else if (canUseInMemoryStore()) {
      inMemoryStore.emergencyContacts.set(contactData.id, contactData);
      contact = contactData;
    } else {
      return res.status(503).json({ success: false, message: 'Database unavailable.' });
    }
    return res.status(201).json({ success: true, message: 'Emergency contact added successfully!', contact });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error adding emergency contact.' });
  }
};

exports.deleteEmergencyContact = async (req, res) => {
  try {
    const userId = req.user.id;
    const contactId = req.params.id;
    if (isMongoConnected()) {
      await UserEmergencyContact.deleteOne({ id: contactId, user_id: userId });
    } else if (canUseInMemoryStore()) {
      const existing = inMemoryStore.emergencyContacts.get(contactId);
      if (existing && existing.user_id === userId) inMemoryStore.emergencyContacts.delete(contactId);
    } else {
      return res.status(503).json({ success: false, message: 'Database unavailable.' });
    }
    return res.status(200).json({ success: true, message: 'Emergency contact removed.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error deleting emergency contact.' });
  }
};

exports.addDocument = async (req, res) => {
  try {
    const userId = req.user.id;
    const { document_type, document_number, front_image_url, back_image_url } = req.body;
    if (!document_type || !document_number) {
      return res.status(400).json({ success: false, message: 'Document type and document number are required.' });
    }

    const docData = {
      id: crypto.randomUUID(),
      user_id: userId,
      document_type,
      document_number: document_number.trim(),
      front_image_url: front_image_url ? stripImageKitSignature(front_image_url) : null,
      back_image_url: back_image_url ? stripImageKitSignature(back_image_url) : null,
      verification_status: 'pending'
    };

    let doc = null;
    if (isMongoConnected()) {
      doc = await UserDocument.create(docData);
      await User.findOneAndUpdate({ id: userId, kyc_status: 'rejected' }, { kyc_status: 'pending' });
    } else if (canUseInMemoryStore()) {
      inMemoryStore.documents.set(docData.id, docData);
      doc = docData;
      if (inMemoryStore.users.has(userId) && inMemoryStore.users.get(userId).kyc_status === 'rejected') {
        inMemoryStore.users.get(userId).kyc_status = 'pending';
      }
    } else {
      return res.status(503).json({ success: false, message: 'Database unavailable.' });
    }

    return res.status(201).json({
      success: true,
      message: 'KYC Document submitted for verification!',
      document: signLicenseOrDocumentRecord(doc)
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error uploading KYC document.' });
  }
};
