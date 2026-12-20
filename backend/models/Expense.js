const mongoose = require('mongoose');

const ExpenseSchema = new mongoose.Schema({
  type: { type: String, enum: ['product_purchase', 'operating'], required: true },
  category: { type: String, trim: true, default: '' },
  description: { type: String, trim: true, default: '' },
  productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', default: null },
  productName: { type: String, trim: true, default: '' },
  quantity: { type: Number, min: 0, default: 0 },
  unitCost: { type: Number, min: 0, default: 0 },
  amount: { type: Number, required: true, min: 0 },
  sourceKey: { type: String, required: true },
  expenseDate: { type: Date, default: Date.now },
  notes: { type: String, default: '' },
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

// Idempotency: the same product-stock operation cannot be expensed twice.
ExpenseSchema.index({ ownerId: 1, sourceKey: 1 }, { unique: true });
ExpenseSchema.index({ ownerId: 1, expenseDate: -1 });
module.exports = mongoose.model('Expense', ExpenseSchema);
