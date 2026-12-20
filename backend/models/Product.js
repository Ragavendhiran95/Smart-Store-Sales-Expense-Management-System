const mongoose = require('mongoose');

const ProductSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  code: { type: String, trim: true, default: '' },
  category: { type: String, required: true, trim: true },
  unitType: { type: String, trim: true, default: '' },
  unit: { type: String, trim: true, default: '' },
  purchasePrice: { type: Number, min: 0, default: 0 },
  price: { type: Number, required: true, min: 0 },
  stock: { type: Number, required: true, min: 0, default: 0 },
  lowStockAlert: { type: Number, min: 0, default: 5 },
  barcode: { type: String, trim: true, default: '' },
  description: { type: String, trim: true, default: '' },
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

ProductSchema.index({ ownerId: 1, code: 1 }, { unique: true, partialFilterExpression: { code: { $type: 'string', $gt: '' } } });
ProductSchema.index({ ownerId: 1, barcode: 1 }, { unique: true, partialFilterExpression: { barcode: { $type: 'string', $gt: '' } } });

module.exports = mongoose.model('Product', ProductSchema);
