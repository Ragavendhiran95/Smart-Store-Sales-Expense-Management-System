const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const LoginSession = require('../models/LoginSession');
const Counter = require('../models/Counter');
const auth = require('../middleware/auth');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const uploadsDir = path.join(__dirname, '..', 'uploads');
const profileFields = ['name', 'storeName', 'storeOpeningDate', 'email', 'mobileNumber', 'storeAddress', 'city', 'state', 'pincode', 'gstNumber'];
function saveProfilePhoto(dataUrl) {
  if (!dataUrl) return '';
  const match = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl));
  if (!match) throw new Error('Profile photo must be a JPG, JPEG or PNG image.');
  const buffer = Buffer.from(match[2], 'base64');
  if (!buffer.length || buffer.length > 2 * 1024 * 1024) throw new Error('Profile photo must be 2 MB or smaller.');
  const isPng = buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  const isJpeg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if ((match[1] === 'png' && !isPng) || (match[1] === 'jpeg' && !isJpeg)) throw new Error('The selected file is not a valid image.');
  fs.mkdirSync(uploadsDir, { recursive: true });
  const filename = `owner-${crypto.randomBytes(16).toString('hex')}.${isPng ? 'png' : 'jpg'}`;
  fs.writeFileSync(path.join(uploadsDir, filename), buffer, { flag: 'wx' });
  return `/uploads/${filename}`;
}
function removeOldPhoto(url) {
  if (!url || !/^\/uploads\/owner-[a-f0-9]+\.(?:png|jpg)$/.test(url)) return;
  try { fs.unlinkSync(path.join(uploadsDir, path.basename(url))); } catch (_) {}
}
function publicUser(user) { const data = user.toObject(); delete data.password; delete data.passwordResetToken; delete data.passwordResetExpires; return data; }

// @route POST /api/auth/forgot-password
// @desc  Create a short-lived, single-use password reset link.
router.post('/forgot-password', async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!email) {
      return res.status(400).json({ message: 'Please enter your email address.' });
    }

    // Always return the same public message so the endpoint does not reveal
    // whether an email address has an account.
    const genericMessage = 'If an account exists for that email, password reset instructions have been created.';
    const user = await User.findOne({ email });
    if (!user) return res.json({ message: genericMessage });

    const rawToken = crypto.randomBytes(32).toString('hex');
    user.passwordResetToken = crypto.createHash('sha256').update(rawToken).digest('hex');
    user.passwordResetExpires = new Date(Date.now() + 15 * 60 * 1000);
    await user.save();

    const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
    const resetUrl = `${frontendUrl}/reset-password/${rawToken}`;

    // Local development helper: show the link in the backend terminal and
    // return it to the local UI. Never expose reset tokens in production.
    if (process.env.NODE_ENV !== 'production') {
      console.log(`\n[LOCAL PASSWORD RESET] ${email}: ${resetUrl}\n`);
      return res.json({ message: genericMessage, developmentResetUrl: resetUrl });
    }

    // Production email delivery must be configured before deploying this flow.
    if (!process.env.PASSWORD_RESET_WEBHOOK_URL) {
      console.error('Password reset requested but no production delivery provider is configured.');
      return res.status(503).json({ message: 'Password reset email is not configured yet. Please contact your store administrator.' });
    }

    // A deployment can connect its approved email service through this webhook.
    const response = await fetch(process.env.PASSWORD_RESET_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(process.env.PASSWORD_RESET_WEBHOOK_TOKEN ? { Authorization: `Bearer ${process.env.PASSWORD_RESET_WEBHOOK_TOKEN}` } : {}) },
      body: JSON.stringify({ to: email, resetUrl, expiresInMinutes: 15 })
    });
    if (!response.ok) throw new Error('Password reset delivery provider rejected the request.');
    return res.json({ message: genericMessage });
  } catch (err) {
    console.error('Forgot password error:', err.message);
    return res.status(500).json({ message: 'Unable to start password reset. Please try again.' });
  }
});

// @route POST /api/auth/reset-password/:token
// @desc  Set a new password using a valid, unexpired, single-use token.
router.post('/reset-password/:token', async (req, res) => {
  try {
    const { password } = req.body;
    if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
      return res.status(400).json({ message: 'Password must be 6–128 characters long.' });
    }

    const hashedToken = crypto.createHash('sha256').update(req.params.token).digest('hex');
    const user = await User.findOne({
      passwordResetToken: hashedToken,
      passwordResetExpires: { $gt: new Date() }
    });
    if (!user) {
      return res.status(400).json({ message: 'This password reset link is invalid or has expired. Please request a new one.' });
    }

    user.password = await bcrypt.hash(password, await bcrypt.genSalt(10));
    user.passwordResetToken = null;
    user.passwordResetExpires = null;
    await user.save();

    return res.json({ message: 'Password updated successfully. You can now sign in with your new password.' });
  } catch (err) {
    console.error('Reset password error:', err.message);
    return res.status(500).json({ message: 'Unable to reset password. Please try again.' });
  }
});

// @route POST /api/auth/register
// @desc  Register new owner
router.post('/register', async (req, res) => {
  try {
    const body = req.body || {};
    const clean = (value) => String(value ?? '').trim();
    const {
      name, username, email, password, storeName, storeOpeningDate,
      mobileNumber, storeAddress, city, state, pincode, gstNumber = '', profilePhotoData = ''
    } = body;

    const required = {
      name, username, email, password, storeName, mobileNumber,
      storeAddress, city, state, pincode
    };
    const missing = Object.entries(required).find(([, value]) => !clean(value));
    if (missing) {
      return res.status(400).json({ message: `${missing[0]} is required.` });
    }

    const normalizedUsername = clean(username).toLowerCase();
    const normalizedEmail = clean(email).toLowerCase();
    const normalizedMobile = clean(mobileNumber).replace(/\D/g, '');
    const normalizedPincode = clean(pincode).replace(/\D/g, '');
    const normalizedGst = clean(gstNumber).toUpperCase();

    if (clean(password).length < 6 || clean(password).length > 128) {
      return res.status(400).json({ message: 'Password must be 6–128 characters long.' });
    }
    if (!/^[a-z0-9_.-]{3,30}$/.test(normalizedUsername)) {
      return res.status(400).json({ message: 'Username must be 3-30 characters and contain only letters, numbers, dot, underscore or hyphen.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return res.status(400).json({ message: 'Enter a valid email address.' });
    }

    // Indian mobile: accept 10-digit national number or 91 + 10 digits.
    let mobile = normalizedMobile;
    if (mobile.length === 12 && mobile.startsWith('91')) mobile = mobile.slice(2);
    if (!/^[6-9]\d{9}$/.test(mobile)) {
      return res.status(400).json({
        message: `Enter a valid 10-digit Indian mobile number. Digits received: ${mobile.length}.`
      });
    }
    if (normalizedPincode.length !== 6) {
      return res.status(400).json({ message: 'Enter a valid 6-digit pincode.' });
    }
    if (normalizedGst && !/^[0-9A-Z]{15}$/.test(normalizedGst)) {
      return res.status(400).json({ message: 'GSTIN must contain 15 letters/numbers.' });
    }

    const existingUser = await User.findOne({
      $or: [{ email: normalizedEmail }, { username: normalizedUsername }]
    }).select('_id email username');
    if (existingUser) {
      return res.status(409).json({
        message: existingUser.email === normalizedEmail ? 'Email already registered. Please sign in or use another email.' : 'Username already taken. Please choose another username.'
      });
    }

    const hashedPassword = await bcrypt.hash(String(password), await bcrypt.genSalt(10));
    const user = new User({
      name: clean(name),
      username: normalizedUsername,
      email: normalizedEmail,
      password: hashedPassword,
      storeName: clean(storeName),
      storeOpeningDate: storeOpeningDate ? new Date(storeOpeningDate) : null,
      mobileNumber: mobile,
      storeAddress: clean(storeAddress),
      city: clean(city),
      state: clean(state),
      pincode: normalizedPincode,
      gstNumber: normalizedGst,
      profilePhotoUrl: profilePhotoData ? saveProfilePhoto(profilePhotoData) : '',
      role: 'owner',
      approvalStatus: 'pending',
      approvalNote: '',
      approvedAt: null,
      approvedBy: null
    });

    await user.save();
    return res.status(201).json({
      message: 'Registration submitted successfully. Your store is waiting for admin approval. You can sign in after it is approved.',
      approvalStatus: 'pending'
    });
  } catch (err) {
    console.error('Registration error:', err);
    if (err.code === 11000) {
      const field = Object.keys(err.keyPattern || {})[0];
      const message = field === 'email' ? 'Email already registered.' :
        field === 'username' ? 'Username already taken.' : 'An account with these details already exists.';
      return res.status(409).json({ message });
    }
    if (['Profile photo must be a JPG, JPEG or PNG image.', 'Profile photo must be 2 MB or smaller.', 'The selected file is not a valid image.'].includes(err.message)) return res.status(400).json({ message: err.message });
    if (err.name === 'ValidationError') {
      return res.status(400).json({ message: Object.values(err.errors).map((item) => item.message).join(' ') });
    }
    return res.status(500).json({ message: 'Server error during registration. Please check the backend log.' });
  }
});

// @route POST /api/auth/login
// @desc  Login user (owner or staff)
router.post('/login', async (req, res) => {
  try {
    const { identifier, email, password } = req.body;
    const loginId = String(identifier || email || '').trim().toLowerCase();

    if (!loginId || !password) {
      return res.status(400).json({ message: 'Please provide username or email and password.' });
    }

    const user = await User.findOne({
      $or: [{ email: loginId }, { username: loginId }, { staffId: loginId.toUpperCase() }]
    });
    if (!user || user.isActive === false) {
      return res.status(400).json({ message: 'Invalid login details or this account is inactive.' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).json({ message: 'Invalid username/email or password.' });
    }
    if (user.role === 'owner' && user.approvalStatus === 'pending') {
      return res.status(403).json({ message: 'Your store registration is pending admin approval. You will be able to sign in after approval.' });
    }
    if (user.role === 'owner' && user.approvalStatus === 'rejected') {
      return res.status(403).json({ message: user.approvalNote ? `Your store registration was rejected: ${user.approvalNote}` : 'Your store registration was rejected. Please contact the administrator.' });
    }

    const ownerId = user.role === 'owner' ? user._id : user.ownerId;
    let sessionId = null;
    if (['owner', 'staff'].includes(user.role) && ownerId) {
      const now = new Date();
      // A new login closes any older still-open session for this same account.
      const previousSessions = await LoginSession.find({ userId: user._id, status: 'active' });
      for (const previous of previousSessions) {
        previous.status = 'expired';
        previous.logoutAt = previous.lastSeenAt || previous.loginAt;
        previous.durationSeconds = Math.max(0, Math.floor((previous.logoutAt - previous.loginAt) / 1000));
        await previous.save();
      }
      const session = await LoginSession.create({
        storeOwnerId: ownerId,
        userId: user._id,
        userName: user.name,
        userEmail: user.email,
        userRole: user.role,
        staffId: user.staffId || '',
        loginAt: now,
        lastSeenAt: now,
        status: 'active'
      });
      sessionId = String(session._id);
    }
    const token = jwt.sign(
      { id: user._id, role: user.role, ownerId, sessionId },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    let storeName = user.storeName;
    if (user.role === 'staff') {
      const owner = await User.findById(user.ownerId);
      storeName = owner ? owner.storeName : '';
    }

    return res.json({
      token,
      user: {
        id: user._id,
        name: user.name,
        username: user.username || '',
        email: user.email,
        role: user.role,
        approvalStatus: user.approvalStatus || 'approved',
        staffId: user.staffId || '',
        mobileNumber: user.mobileNumber || '',
        storeName,
        storeOpeningDate: user.storeOpeningDate || null,
        profilePhotoUrl: user.profilePhotoUrl || '',
        storeAddress: user.storeAddress || '', city: user.city || '', state: user.state || '',
        pincode: user.pincode || '', gstNumber: user.gstNumber || ''
      }
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ message: 'Server error during login.' });
  }
});

// Staff IDs are globally unique and allocated from an atomic, never-decreasing counter.
router.get('/staff/next-id', auth, async (req, res) => {
  if (req.user.role !== 'owner') return res.status(403).json({ message: 'Owner access only' });
  try {
    const existingIds = await User.find({ role: 'staff', staffId: /^STF\d+$/ }).select('staffId').lean();
    const maxExisting = existingIds.length ? Math.max(...existingIds.map(x => Number(x.staffId.slice(3)) || 0)) : 0;
    await Counter.updateOne({ _id: 'staff-global' }, { $max: { sequence: maxExisting } }, { upsert: true });
    const counter = await Counter.findOne({ _id: 'staff-global' }).lean();
    return res.json({ staffId: `STF${String((counter?.sequence || 0) + 1).padStart(3, '0')}` });
  } catch (err) { return res.status(500).json({ message: 'Could not generate Staff ID' }); }
});

router.post('/add-staff', auth, async (req, res) => {
  try {
    if (req.user.role !== 'owner') return res.status(403).json({ message: 'Only owners can add staff' });
    const name = String(req.body.name || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const confirmPassword = String(req.body.confirmPassword || '');
    const mobileNumber = String(req.body.mobileNumber || '').replace(/\D/g, '');
    if (!name || !email || !password || !confirmPassword) return res.status(400).json({ message: 'Name, email, password and confirm password are required.' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ message: 'Enter a valid email address.' });
    if (password.length < 6 || password.length > 128) return res.status(400).json({ message: 'Password must be 6–128 characters long.' });
    if (password !== confirmPassword) return res.status(400).json({ message: 'Password and confirm password do not match.' });
    if (mobileNumber && !/^\d{10}$/.test(mobileNumber)) return res.status(400).json({ message: 'Mobile number must contain 10 digits.' });
    const owner = await User.findOne({ _id: req.user.id, role: 'owner' });
    if (!owner) return res.status(404).json({ message: 'Owner account not found.' });
    if (await User.findOne({ email })) return res.status(409).json({ message: 'Email already registered.' });

    const existingIds = await User.find({ role: 'staff', staffId: /^STF\d+$/ }).select('staffId').lean();
    const maxExisting = existingIds.length ? Math.max(...existingIds.map(x => Number(x.staffId.slice(3)) || 0)) : 0;
    await Counter.updateOne({ _id: 'staff-global' }, { $max: { sequence: maxExisting } }, { upsert: true });
    const counter = await Counter.findOneAndUpdate(
      { _id: 'staff-global' }, { $inc: { sequence: 1 } },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
    const staffId = `STF${String(counter.sequence).padStart(3, '0')}`;
    const hashedPassword = await bcrypt.hash(password, await bcrypt.genSalt(10));
    const staff = new User({ name, email, password: hashedPassword, staffId, mobileNumber, storeName: owner.storeName, role: 'staff', ownerId: owner._id, isActive: true });
    await staff.save();
    return res.status(201).json({ message: 'Staff account created successfully.', staff: {
      id: staff._id, staffId: staff.staffId, name: staff.name, email: staff.email,
      mobileNumber: staff.mobileNumber, role: staff.role, isActive: staff.isActive, createdAt: staff.createdAt
    } });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ message: 'Email or Staff ID already exists. Please try again.' });
    console.error('Add staff error:', err);
    return res.status(500).json({ message: 'Could not create staff account.' });
  }
});

router.get('/staff', auth, async (req, res) => {
  try {
    if (req.user.role !== 'owner') return res.status(403).json({ message: 'Access denied' });
    const staffList = await User.find({ ownerId: req.user.id, role: 'staff' })
      .select('-password -passwordResetToken -passwordResetExpires').sort({ createdAt: -1 });
    res.json(staffList);
  } catch (err) { res.status(500).json({ message: 'Server error', error: err.message }); }
});

router.patch('/staff/:id/status', auth, async (req, res) => {
  try {
    if (req.user.role !== 'owner') return res.status(403).json({ message: 'Access denied' });
    if (typeof req.body.isActive !== 'boolean') return res.status(400).json({ message: 'isActive must be true or false.' });
    const staff = await User.findOneAndUpdate({ _id: req.params.id, ownerId: req.user.id, role: 'staff' },
      { $set: { isActive: req.body.isActive } }, { new: true })
      .select('-password -passwordResetToken -passwordResetExpires');
    if (!staff) return res.status(404).json({ message: 'Staff member not found.' });
    res.json({ message: req.body.isActive ? 'Staff account activated.' : 'Staff account deactivated.', staff });
  } catch (err) { res.status(500).json({ message: 'Could not update staff status.' }); }
});

router.put('/staff/:id', auth, async (req, res) => {
  try {
    if (req.user.role !== 'owner') return res.status(403).json({ message: 'Access denied' });
    const staff = await User.findOne({ _id: req.params.id, ownerId: req.user.id, role: 'staff' });
    if (!staff) return res.status(404).json({ message: 'Staff member not found.' });
    const name = String(req.body.name ?? staff.name).trim();
    const email = String(req.body.email ?? staff.email).trim().toLowerCase();
    const mobile = String(req.body.mobileNumber ?? staff.mobileNumber).replace(/\D/g, '');
    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ message: 'Enter a valid name and email.' });
    if (mobile && !/^\d{10}$/.test(mobile)) return res.status(400).json({ message: 'Mobile number must contain 10 digits.' });
    if (await User.findOne({ email, _id: { $ne: staff._id } })) return res.status(409).json({ message: 'Email already registered.' });
    staff.name = name; staff.email = email; staff.mobileNumber = mobile;
    await staff.save();
    res.json({ message: 'Staff details updated.', staff: { id: staff._id, staffId: staff.staffId, name, email, mobileNumber: mobile, isActive: staff.isActive } });
  } catch (err) { res.status(500).json({ message: 'Could not update staff details.' }); }
});

router.get('/staff/:id/sales-summary', auth, async (req, res) => {
  try {
    if (req.user.role !== 'owner') return res.status(403).json({ message: 'Owner access only.' });
    const staff = await User.findOne({ _id: req.params.id, ownerId: req.user.id, role: 'staff' }).select('staffId name email');
    if (!staff) return res.status(404).json({ message: 'Staff member not found.' });
    const Sale = require('../models/Sale');
    const ownerObjectId = new (require('mongoose').Types.ObjectId)(req.user.ownerId);
    const rows = await Sale.aggregate([
      { $match: { ownerId: ownerObjectId, createdBy: staff._id, status: 'completed' } },
      { $group: { _id: null, bills: { $sum: 1 }, sales: { $sum: '$totalAmount' }, paid: { $sum: '$amountPaid' } } }
    ]);
    const result = rows[0] || { bills: 0, sales: 0, paid: 0 };
    const customerIds = await Sale.distinct('customerId', { ownerId: req.user.ownerId, createdBy: staff._id, status: 'completed', customerId: { $ne: null } });
    const customerBalances = customerIds.length ? await require('../models/Customer').aggregate([
      { $match: { ownerId: ownerObjectId, _id: { $in: customerIds } } },
      { $group: { _id: null, outstanding: { $sum: '$balanceDue' } } }
    ]) : [];
    const walkInBalances = await Sale.aggregate([
      { $match: { ownerId: ownerObjectId, createdBy: staff._id, status: 'completed', customerId: null } },
      { $group: { _id: null, outstanding: { $sum: '$balanceDue' } } }
    ]);
    result.outstanding = (customerBalances[0]?.outstanding || 0) + (walkInBalances[0]?.outstanding || 0);
    const history = await Sale.find({ ownerId: req.user.ownerId, createdBy: staff._id, status: 'completed' })
      .sort({ createdAt: -1 }).limit(100)
      .select('saleNumber customerName createdAt totalAmount amountPaid balanceDue paymentMethod paymentStatus').lean();
    return res.json({ staff, ...result, history });
  } catch (err) { return res.status(500).json({ message: 'Could not load staff sales summary.' }); }
});

router.patch('/staff/:id/reset-password', auth, async (req, res) => {
  try {
    if (req.user.role !== 'owner') return res.status(403).json({ message: 'Access denied' });
    const password = String(req.body.password || '');
    if (password.length < 6 || password.length > 128) return res.status(400).json({ message: 'Password must be 6–128 characters long.' });
    const staff = await User.findOne({ _id: req.params.id, ownerId: req.user.id, role: 'staff' });
    if (!staff) return res.status(404).json({ message: 'Staff member not found.' });
    staff.password = await bcrypt.hash(password, await bcrypt.genSalt(10));
    await staff.save();
    res.json({ message: 'Staff password reset successfully.' });
  } catch (err) { res.status(500).json({ message: 'Could not reset staff password.' }); }
});

// Legacy delete endpoint deactivates instead of deleting, preserving Staff IDs and historical attribution.
router.delete('/staff/:id', auth, async (req, res) => {
  try {
    if (req.user.role !== 'owner') return res.status(403).json({ message: 'Access denied' });
    const staff = await User.findOneAndUpdate({ _id: req.params.id, ownerId: req.user.id, role: 'staff' },
      { $set: { isActive: false } }, { new: true });
    if (!staff) return res.status(404).json({ message: 'Staff member not found' });
    res.json({ message: 'Staff member deactivated. Historical sales and Staff ID were preserved.' });
  } catch (err) { res.status(500).json({ message: 'Server error', error: err.message }); }
});

// @route PUT /api/auth/profile
// @desc Update the authenticated owner's registration/profile details and photo.
router.put('/profile', auth, async (req, res) => {
  try {
    if (req.user.role !== 'owner') return res.status(403).json({ message: 'Owner access only.' });
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: 'Owner account not found.' });
    const body = req.body || {};
    for (const key of profileFields) {
      if (Object.prototype.hasOwnProperty.call(body, key)) user[key] = String(body[key] ?? '').trim();
    }
    if (body.email) {
      const email = String(body.email).trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ message: 'Enter a valid email address.' });
      const duplicate = await User.findOne({ email, _id: { $ne: user._id } }).select('_id');
      if (duplicate) return res.status(409).json({ message: 'Email already registered.' });
      user.email = email;
    }
    if (body.mobileNumber !== undefined) {
      const mobile = String(body.mobileNumber).replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
      if (mobile && !/^[6-9]\d{9}$/.test(mobile)) return res.status(400).json({ message: 'Enter a valid 10-digit Indian mobile number.' });
      user.mobileNumber = mobile;
    }
    if (body.pincode !== undefined && body.pincode && !/^\d{6}$/.test(String(body.pincode))) return res.status(400).json({ message: 'Enter a valid 6-digit pincode.' });
    if (body.gstNumber !== undefined && body.gstNumber && !/^[0-9A-Za-z]{15}$/.test(String(body.gstNumber))) return res.status(400).json({ message: 'GSTIN must contain 15 letters/numbers.' });
    if (body.profilePhotoData) {
      const newUrl = saveProfilePhoto(body.profilePhotoData);
      removeOldPhoto(user.profilePhotoUrl);
      user.profilePhotoUrl = newUrl;
    } else if (body.removeProfilePhoto === true || body.removeProfilePhoto === 'true') {
      removeOldPhoto(user.profilePhotoUrl);
      user.profilePhotoUrl = '';
    }
    await user.save();
    return res.json({ message: 'Owner profile updated successfully.', user: publicUser(user) });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ message: 'Email already registered.' });
    if (err.message && /Profile photo|selected file/.test(err.message)) return res.status(400).json({ message: err.message });
    console.error('Profile update error:', err.message);
    return res.status(500).json({ message: 'Unable to update owner profile.' });
  }
});

// @route GET /api/auth/me
// @desc  Get current user
router.get('/me', auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('-password -passwordResetToken -passwordResetExpires');
    if (!user || user.isActive === false) return res.status(401).json({ message: 'Account inactive.' });
    const data = user.toObject();
    if (user.role === 'staff') { const owner = await User.findById(user.ownerId).select('storeName'); data.storeName = owner?.storeName || ''; }
    res.json(data);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;
