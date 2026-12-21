const mongoose = require('mongoose');

const UserSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true
  },
  username: {
    type: String,
    trim: true,
    lowercase: true,
    unique: true,
    sparse: true
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true
  },
  password: {
    type: String,
    required: true
  },
  role: {
    type: String,
    enum: ['owner', 'staff', 'admin'],
    default: 'owner'
  },
  staffId: { type: String, unique: true, sparse: true, trim: true, uppercase: true },
  isActive: { type: Boolean, default: true },
  // Updated by authenticated owner/staff heartbeat; used for Live/Inactive display.
  lastSeenAt: { type: Date, default: null, index: true },
  // Missing status on legacy records defaults to approved so current users keep access.
  approvalStatus: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'approved', index: true },
  approvalNote: { type: String, default: '', trim: true, maxlength: 500 },
  approvedAt: { type: Date, default: null },
  approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  storeOpeningDate: { type: Date, default: null },
  storeName: {
    type: String,
    required: true,
    trim: true
  },
  mobileNumber: { type: String, default: '', trim: true },
  profilePhotoUrl: { type: String, default: '' },
  storeAddress: { type: String, default: '', trim: true },
  city: { type: String, default: '', trim: true },
  state: { type: String, default: '', trim: true },
  pincode: { type: String, default: '', trim: true },
  gstNumber: { type: String, default: '', trim: true, uppercase: true },
  ownerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  passwordResetToken: { type: String, default: null },
  passwordResetExpires: { type: Date, default: null }
}, { timestamps: true });

module.exports = mongoose.model('User', UserSchema);
