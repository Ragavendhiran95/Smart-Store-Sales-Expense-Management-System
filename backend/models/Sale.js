const mongoose = require('mongoose');
const Counter = require('./Counter');

const SaleItemSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  productName: { type: String, required: true },
  quantity: { type: Number, required: true, min: 1 },
  unitPrice: { type: Number, required: true },
  // Cost snapshot at checkout; historical profit must not change when product cost is edited later.
  costPrice: { type: Number, min: 0, default: 0 },
  subtotal: { type: Number, required: true }
});

const SaleSchema = new mongoose.Schema({
  saleNumber: { type: String, unique: true },
  requestId: { type: String, sparse: true, unique: true },
  customerName: { type: String, trim: true, default: 'Walk-in Customer' },
  customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', default: null },
  customerCode: { type: String, default: '' },
  customerPhone: { type: String, trim: true, default: '' },
  previousBalance: { type: Number, default: 0 },
  amountPaid: { type: Number, default: 0 },
  payments: [{ amount: { type: Number, min: 0 }, method: { type: String }, notes: { type: String }, paidAt: { type: Date, default: Date.now }, receivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }, receivedByName: { type: String, default: '' }, receivedByRole: { type: String, default: '' } }],
  balanceDue: { type: Number, default: 0 },
  paymentStatus: { type: String, enum: ['paid', 'partial', 'unpaid'], default: 'paid' },
  items: [SaleItemSchema],
  subtotal: { type: Number, required: true },
  discount: { type: Number, default: 0, min: 0 },
  tax: { type: Number, default: 0, min: 0 },
  totalAmount: { type: Number, required: true },
  paymentMethod: { type: String, enum: ['cash', 'card', 'upi', 'bank_transfer', 'other'], default: 'cash' },
  status: { type: String, enum: ['completed', 'pending', 'cancelled', 'returned'], default: 'completed' },
  notes: { type: String, default: '' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  createdByStaffId: { type: String, default: '' },
  createdByName: { type: String, default: '' },
  createdByEmail: { type: String, default: '' },
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  sfSynced: { type: Boolean, default: false },
  sfOpportunityId: { type: String, default: null }
}, { timestamps: true });

// Atomic per-month counter prevents duplicate invoice numbers during concurrent billing.
SaleSchema.pre('save', async function () {
  if (this.saleNumber) return;
  const now = new Date();
  const year = String(now.getFullYear()).slice(-2);
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const prefix = `SALE-${year}${month}-`;
  const key = `sale-${year}${month}`;
  const latest = await mongoose.model('Sale').findOne({ saleNumber: new RegExp(`^${prefix}`) }).sort({ saleNumber: -1 }).select('saleNumber').lean();
  const legacySequence = latest ? (parseInt(latest.saleNumber.slice(prefix.length), 10) || 0) : 0;
  await Counter.updateOne({ _id: key }, { $setOnInsert: { sequence: legacySequence } }, { upsert: true });
  const counter = await Counter.findOneAndUpdate(
    { _id: key }, { $inc: { sequence: 1 } }, { new: true, upsert: true }
  );
  this.saleNumber = `${prefix}${String(counter.sequence).padStart(4, '0')}`;
});

SaleSchema.index({ ownerId: 1, createdAt: -1 });
SaleSchema.index({ ownerId: 1, customerId: 1, createdAt: -1 });
SaleSchema.index({ ownerId: 1, 'payments.paidAt': 1, 'payments.method': 1 });

module.exports = mongoose.model('Sale', SaleSchema);
