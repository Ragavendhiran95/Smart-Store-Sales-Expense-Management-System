const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const User = require('../models/User');
const LoginSession = require('../models/LoginSession');
const auth = require('../middleware/auth');

router.use(auth);
router.use((req, res, next) => {
  if (req.user.role !== 'admin') return res.status(403).json({ message: 'Super Admin access only.' });
  next();
});

router.get('/overview', async (req, res) => {
  try {
    const [totalStores, pendingStores, approvedStores, rejectedStores, totalStaff] = await Promise.all([
      User.countDocuments({ role: 'owner' }),
      User.countDocuments({ role: 'owner', approvalStatus: 'pending' }),
      User.countDocuments({ role: 'owner', approvalStatus: 'approved' }),
      User.countDocuments({ role: 'owner', approvalStatus: 'rejected' }),
      User.countDocuments({ role: 'staff' })
    ]);
    res.json({ totalStores, pendingStores, approvedStores, rejectedStores, totalStaff });
  } catch (err) {
    console.error('Admin overview error:', err.message);
    res.status(500).json({ message: 'Unable to load admin overview.' });
  }
});

router.get('/stores', async (req, res) => {
  try {
    const status = ['pending', 'approved', 'rejected'].includes(req.query.status) ? req.query.status : null;
    const filter = { role: 'owner' };
    if (status) filter.approvalStatus = status;
    const stores = await User.find(filter)
      .select('-password -passwordResetToken -passwordResetExpires')
      .sort({ createdAt: -1 }).limit(500).lean();
    const now = Date.now();
    res.json(stores.map(store => {
      const lastSeen = store.lastSeenAt ? new Date(store.lastSeenAt).getTime() : 0;
      const isOnline = Boolean(lastSeen && Number.isFinite(lastSeen) && now >= lastSeen && now - lastSeen <= 2 * 60 * 1000);
      return {
        ...store,
        approvalStatus: store.approvalStatus || 'approved',
        isOnline,
        lastSeenAt: store.lastSeenAt || null
      };
    }));
  } catch (err) {
    console.error('Admin stores error:', err.message);
    res.status(500).json({ message: 'Unable to load store requests.' });
  }
});

router.get('/stores/:id/history', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid store ID.' });
    const store = await User.findOne({ _id: req.params.id, role: 'owner' }).select('_id storeName');
    if (!store) return res.status(404).json({ message: 'Store not found.' });

    // Treat a session with no heartbeat for 2 minutes as an unexpected disconnect.
    const cutoff = new Date(Date.now() - 2 * 60 * 1000);
    const staleSessions = await LoginSession.find({
      storeOwnerId: store._id, status: 'active', lastSeenAt: { $lt: cutoff }
    }).select('_id loginAt lastSeenAt');
    for (const session of staleSessions) {
      session.status = 'expired';
      session.logoutAt = session.lastSeenAt || session.loginAt;
      session.durationSeconds = Math.max(0, Math.floor((session.logoutAt - session.loginAt) / 1000));
      await session.save();
    }

    const sessions = await LoginSession.find({ storeOwnerId: store._id })
      .sort({ loginAt: -1 }).limit(500).lean();
    const now = Date.now();
    res.json({
      store: { id: store._id, storeName: store.storeName },
      sessions: sessions.map(item => ({
        ...item,
        durationSeconds: item.status === 'active'
          ? Math.max(0, Math.floor((now - new Date(item.loginAt).getTime()) / 1000))
          : item.durationSeconds
      }))
    });
  } catch (err) {
    console.error('Admin session history error:', err.message);
    res.status(500).json({ message: 'Unable to load login history.' });
  }
});

router.patch('/stores/:id/approval', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid store ID.' });
    const status = String(req.body.status || '').toLowerCase();
    const note = String(req.body.note || '').trim().slice(0, 500);
    if (!['approved', 'rejected'].includes(status)) return res.status(400).json({ message: 'Choose approve or reject.' });
    if (status === 'rejected' && !note) return res.status(400).json({ message: 'Please enter a reason for rejection.' });
    const store = await User.findOne({ _id: req.params.id, role: 'owner' });
    if (!store) return res.status(404).json({ message: 'Store request not found.' });
    store.approvalStatus = status;
    store.approvalNote = status === 'rejected' ? note : '';
    store.approvedAt = status === 'approved' ? new Date() : null;
    store.approvedBy = status === 'approved' ? req.user.id : null;
    await store.save();
    res.json({ message: status === 'approved' ? 'Store approved successfully.' : 'Store request rejected.', store: { id: store._id, approvalStatus: store.approvalStatus, approvalNote: store.approvalNote } });
  } catch (err) {
    console.error('Admin approval error:', err.message);
    res.status(500).json({ message: 'Unable to update store approval.' });
  }
});

router.patch('/stores/:id/active', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid store ID.' });
    if (typeof req.body.isActive !== 'boolean') return res.status(400).json({ message: 'isActive must be true or false.' });
    const store = await User.findOneAndUpdate(
      { _id: req.params.id, role: 'owner', approvalStatus: 'approved' },
      { $set: { isActive: req.body.isActive } }, { new: true }
    ).select('_id name storeName isActive');
    if (!store) return res.status(404).json({ message: 'Approved store not found.' });
    res.json({ message: req.body.isActive ? 'Store activated.' : 'Store suspended.', store });
  } catch (err) {
    console.error('Admin store status error:', err.message);
    res.status(500).json({ message: 'Unable to update store status.' });
  }
});

module.exports = router;
