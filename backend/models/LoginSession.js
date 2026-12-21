const mongoose = require('mongoose');

const LoginSessionSchema = new mongoose.Schema({
  storeOwnerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  userName: { type: String, default: '' },
  userEmail: { type: String, default: '' },
  userRole: { type: String, enum: ['owner', 'staff'], required: true },
  staffId: { type: String, default: '' },
  loginAt: { type: Date, required: true, default: Date.now, index: true },
  logoutAt: { type: Date, default: null },
  lastSeenAt: { type: Date, default: Date.now },
  status: { type: String, enum: ['active', 'logged_out', 'expired'], default: 'active', index: true },
  durationSeconds: { type: Number, default: 0 }
}, { timestamps: true });

LoginSessionSchema.index({ storeOwnerId: 1, loginAt: -1 });
module.exports = mongoose.model('LoginSession', LoginSessionSchema);
