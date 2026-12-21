const express = require('express');
const router = express.Router();
const User = require('../models/User');
const auth = require('../middleware/auth');

// Owners and their staff send a heartbeat while signed in.
// A staff heartbeat updates the parent store owner's presence.
router.post('/heartbeat', auth, async (req, res) => {
  try {
    const account = await User.findById(req.user.id)
      .select('_id role ownerId isActive')
      .lean();

    if (!account || account.isActive === false) {
      return res.status(401).json({ message: 'Account is not active.' });
    }

    let ownerId = null;
    if (account.role === 'owner') {
      ownerId = account._id;
    } else if (account.role === 'staff' && account.ownerId) {
      ownerId = account.ownerId;
    } else {
      return res.status(200).json({ message: 'Presence heartbeat accepted.' });
    }

    await User.updateOne(
      { _id: ownerId, role: 'owner', isActive: true, approvalStatus: 'approved' },
      { $set: { lastSeenAt: new Date() } }
    );

    return res.status(200).json({ message: 'Presence heartbeat accepted.' });
  } catch (err) {
    console.error('Presence heartbeat error:', err.message);
    return res.status(500).json({ message: 'Unable to update presence.' });
  }
});

module.exports = router;
