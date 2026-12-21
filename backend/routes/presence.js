const express = require('express');
const router = express.Router();
const User = require('../models/User');
const LoginSession = require('../models/LoginSession');
const auth = require('../middleware/auth');

router.post('/heartbeat', auth, async (req, res) => {
  try {
    if (!['owner', 'staff'].includes(req.user.role)) return res.status(200).json({ message: 'Presence heartbeat accepted.' });
    const now = new Date();
    const ownerId = req.user.ownerId;
    await User.updateOne({ _id: ownerId, role: 'owner', isActive: true, approvalStatus: 'approved' }, { $set: { lastSeenAt: now } });
    if (req.user.sessionId) {
      await LoginSession.updateOne(
        { _id: req.user.sessionId, userId: req.user.id, status: 'active' },
        { $set: { lastSeenAt: now } }
      );
    }
    return res.json({ message: 'Presence heartbeat accepted.' });
  } catch (err) {
    console.error('Presence heartbeat error:', err.message);
    return res.status(500).json({ message: 'Unable to update presence.' });
  }
});

router.post('/logout', auth, async (req, res) => {
  try {
    if (req.user.sessionId) {
      const now = new Date();
      const session = await LoginSession.findOne({ _id: req.user.sessionId, userId: req.user.id, status: 'active' });
      if (session) {
        session.status = 'logged_out';
        session.logoutAt = now;
        session.lastSeenAt = now;
        session.durationSeconds = Math.max(0, Math.floor((now - session.loginAt) / 1000));
        await session.save();
      }
    }
    return res.json({ message: 'Logout recorded.' });
  } catch (err) {
    console.error('Presence logout error:', err.message);
    return res.status(500).json({ message: 'Unable to record logout.' });
  }
});

module.exports = router;
