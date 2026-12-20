const mongoose = require('mongoose');

const CustomerSchema = new mongoose.Schema({
  // Permanent public-facing customer ID. Existing values are never rewritten.
  customerCode: { type: String, unique: true, sparse: true },
  name: { type: String, required: true, trim: true },
  phone: { type: String, trim: true, default: '' },
  email: { type: String, trim: true, lowercase: true, default: '' },
  address: { type: String, trim: true, default: '' },
  notes: { type: String, trim: true, default: '' },
  totalBilled: { type: Number, default: 0 },
  totalPaid: { type: Number, default: 0 },
  balanceDue: { type: Number, default: 0 },
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

// A non-empty mobile number may belong to only one customer per store.
// Empty phone values are excluded so walk-in/customer records can omit mobile.
CustomerSchema.index(
  { ownerId: 1, phone: 1 },
  { unique: true, partialFilterExpression: { phone: { $type: 'string', $gt: '' } } }
);
CustomerSchema.index({ ownerId: 1, name: 1 });

module.exports = mongoose.model('Customer', CustomerSchema);
