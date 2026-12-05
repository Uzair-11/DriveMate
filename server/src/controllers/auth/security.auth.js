const bcrypt = require('bcryptjs');
const { User, UserSession } = require('../../models');
const {
  inMemoryStore,
  isMongoConnected,
  canUseInMemoryStore
} = require('../../services/token.service');
const { validatePasswordLength, findUserById } = require('./helpers.auth');

exports.changePassword = async (req, res) => {
  try {
    const userId = req.user.id;
    const { current_password, new_password } = req.body;

    if (!current_password || !new_password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide both current and new password.'
      });
    }

    const passCheck = validatePasswordLength(new_password, 'New password');
    if (!passCheck.valid) {
      return res.status(400).json({ success: false, message: passCheck.message });
    }

    const { user, dbAvailable } = await findUserById(userId);
    if (!dbAvailable) {
      return res.status(503).json({ success: false, message: 'Database unavailable.' });
    }
    if (!user) {
      return res.status(404).json({ success: false, message: 'User account not found.' });
    }

    const isMatch = await bcrypt.compare(current_password, user.password_hash);
    if (!isMatch) {
      return res.status(400).json({ success: false, message: 'Current password is incorrect.' });
    }

    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(new_password, salt);

    if (isMongoConnected()) {
      await User.updateOne({ id: userId }, { password_hash });
      const sessionFilter = req.sessionId
        ? { user_id: userId, id: { $ne: req.sessionId }, revoked_at: null }
        : { user_id: userId, revoked_at: null };
      await UserSession.updateMany(sessionFilter, { $set: { revoked_at: new Date() } });
    } else if (canUseInMemoryStore()) {
      user.password_hash = password_hash;
      for (const s of inMemoryStore.sessions.values()) {
        if (s.user_id === userId && s.id !== req.sessionId && !s.revoked_at) {
          s.revoked_at = new Date();
        }
      }
    }

    return res.status(200).json({ success: true, message: 'Password changed successfully!' });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error changing password.' });
  }
};

exports.getSessions = async (req, res) => {
  try {
    const userId = req.user.id;
    let sessions = [];
    if (isMongoConnected()) {
      sessions = await UserSession.find({ user_id: userId, revoked_at: null }).sort({ created_at: -1 });
    } else if (canUseInMemoryStore()) {
      sessions = Array.from(inMemoryStore.sessions.values()).filter(s => s.user_id === userId && !s.revoked_at);
    } else {
      return res.status(503).json({ success: false, message: 'Database unavailable.' });
    }
    return res.status(200).json({ success: true, sessions });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error fetching active sessions.' });
  }
};

exports.revokeSession = async (req, res) => {
  try {
    const userId = req.user.id;
    const sessionId = req.params.id;
    if (isMongoConnected()) {
      const matchQuery = { user_id: userId, $or: [{ id: sessionId }] };
      if (sessionId.match(/^[0-9a-fA-F]{24}$/)) {
        matchQuery.$or.push({ _id: sessionId });
      }
      await UserSession.updateMany(matchQuery, { $set: { revoked_at: new Date() } });
    } else if (canUseInMemoryStore()) {
      const s = inMemoryStore.sessions.get(sessionId);
      if (s && s.user_id === userId) s.revoked_at = new Date();
    } else {
      return res.status(503).json({ success: false, message: 'Database unavailable.' });
    }
    return res.status(200).json({ success: true, message: 'Device session revoked successfully.' });
  } catch (error) {
    console.error('[DriveMate Auth] Revoke Session Error:', error);
    return res.status(500).json({ success: false, message: 'Server error revoking session.' });
  }
};

exports.updateCurrentSessionLocation = async (req, res) => {
  try {
    const userId = req.user.id;
    const { location } = req.body;
    if (!location) {
      return res.status(400).json({ success: false, message: 'Location is required.' });
    }

    if (isMongoConnected()) {
      const query = req.sessionId
        ? { id: req.sessionId, user_id: userId, revoked_at: null }
        : { user_id: userId, revoked_at: null };
      const latestSession = await UserSession.findOne(query).sort({ created_at: -1 });
      if (latestSession) {
        latestSession.location = location;
        await latestSession.save();
      }
    } else if (canUseInMemoryStore()) {
      const activeUserSessions = Array.from(inMemoryStore.sessions.values()).filter(
        s => s.user_id === userId && !s.revoked_at
      );
      const target = req.sessionId
        ? activeUserSessions.find(s => s.id === req.sessionId)
        : activeUserSessions[activeUserSessions.length - 1];
      if (target) target.location = location;
    } else {
      return res.status(503).json({ success: false, message: 'Database unavailable.' });
    }

    return res.status(200).json({
      success: true,
      message: 'Session location updated successfully.',
      location
    });
  } catch (error) {
    console.error('[DriveMate Auth] Update Session Location Error:', error);
    return res.status(500).json({ success: false, message: 'Server error updating session location.' });
  }
};
