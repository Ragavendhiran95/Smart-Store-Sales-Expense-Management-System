const express = require('express');
const router = express.Router();
const Product = require('../models/Product');
const Expense = require('../models/Expense');
const { ensureOpeningStockExpense } = require('../services/inventoryExpenseService');
const auth = require('../middleware/auth');

// Exact, owner-scoped Product Code lookup used by POS keyboard/barcode entry.
// ProductSchema already has a compound unique index on { ownerId, code }.
router.get('/code/:code', auth, async (req, res) => {
  try {
    const code = String(req.params.code || '').trim();
    if (!/^\d{4,6}$/.test(code)) {
      return res.status(400).json({ message: 'Product Code must contain 4–6 digits' });
    }
    // Match both the dedicated Product Code and barcode. Some older product
    // records may have been saved with the code in a legacy productCode field.
    const product = await Product.findOne({
      ownerId: req.user.ownerId,
      $or: [{ code }, { barcode: code }, { productCode: code }]
    }).select('_id name code barcode productCode unit unitType price stock').lean();
    if (!product) return res.status(404).json({ message: 'Product Not Found' });
    return res.json(product);
  } catch (err) {
    return res.status(500).json({ message: 'Product lookup failed', error: err.message });
  }
});

router.get('/', auth, async (req, res) => {
  try {
    let productsQuery = Product.find({ ownerId: req.user.ownerId }).sort({ createdAt: -1 });
    // Staff can inspect sellable inventory but not purchase-cost information.
    if (req.user.role === 'staff') productsQuery = productsQuery.select('_id name code barcode productCode category unitType unit price stock lowStockAlert description createdAt');
    const products = await productsQuery;
    res.json(products);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

router.post('/', auth, async (req, res) => {
  try {
    if (req.user.role !== 'owner') return res.status(403).json({ message: 'Only owners can add products' });
    const { name, code, category, unitType, unit, purchasePrice, price, stock, lowStockAlert, barcode, description } = req.body;
    if (!name || !unitType || !unit || purchasePrice === undefined || price === undefined || stock === undefined) {
      return res.status(400).json({ message: 'Please fill all required fields' });
    }
    if (!['Weight', 'Volume', 'Quantity'].includes(unitType)) {
      return res.status(400).json({ message: 'Select a valid unit type' });
    }
    if (![purchasePrice, price, stock, lowStockAlert ?? 5].every(value => Number.isFinite(Number(value)) && Number(value) >= 0)) {
      return res.status(400).json({ message: 'Price and stock values must be valid non-negative numbers' });
    }
    if (unitType === 'Quantity' && !Number.isInteger(Number(stock))) {
      return res.status(400).json({ message: 'Quantity product stock must be a whole number' });
    }
    const cleanBarcode = String(barcode || '').trim();
    const cleanCode = String(code || '').trim();
    if (!/^\d{4,6}$/.test(cleanCode)) {
      return res.status(400).json({ message: 'Product Code must contain 4–6 digits' });
    }
    const product = new Product({
      name, code: cleanCode, category: category || unitType, unitType, unit,
      purchasePrice, price, stock, lowStockAlert: lowStockAlert ?? 5,
      barcode: cleanBarcode || undefined, description, ownerId: req.user.ownerId
    });
    await product.save();
    // Initial stock is a purchase event. Upsert is retry-safe if the API is
    // retried or the previous request saved the product but failed afterward.
    await ensureOpeningStockExpense(product, req.user.ownerId);
    res.status(201).json(product);
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ message: 'Product code or barcode already exists in your store' });
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

router.put('/:id', auth, async (req, res) => {
  try {
    if (req.user.role !== 'owner') return res.status(403).json({ message: 'Only owners can update products' });
    const product = await Product.findOne({ _id: req.params.id, ownerId: req.user.ownerId });
    if (!product) return res.status(404).json({ message: 'Product not found' });
    const oldStock = Number(product.stock || 0);
    const fields = ['name', 'code', 'category', 'unitType', 'unit', 'purchasePrice', 'price', 'stock', 'lowStockAlert', 'barcode', 'description'];
    fields.forEach(field => { if (req.body[field] !== undefined) product[field] = req.body[field]; });
    product.barcode = String(product.barcode || '').trim();
    product.code = String(product.code || '').trim();
    if (!/^\d{4,6}$/.test(product.code)) {
      return res.status(400).json({ message: 'Product Code must contain 4–6 digits' });
    }
    if (!product.category && product.unitType) product.category = product.unitType;
    if (product.unitType && !['Weight', 'Volume', 'Quantity'].includes(product.unitType)) {
      return res.status(400).json({ message: 'Select a valid unit type' });
    }
    if (![product.purchasePrice, product.price, product.stock, product.lowStockAlert ?? 5].every(value => Number.isFinite(Number(value)) && Number(value) >= 0)) {
      return res.status(400).json({ message: 'Price and stock values must be valid non-negative numbers' });
    }
    if (product.unitType === 'Quantity' && !Number.isInteger(Number(product.stock))) {
      return res.status(400).json({ message: 'Quantity product stock must be a whole number' });
    }
    await product.save();
    // Only a positive stock delta represents a new stock purchase. Editing price/name alone is not expensed.
    const addedQty = Math.max(0, Number(product.stock || 0) - oldStock);
    if (addedQty > 0 && Number(product.purchasePrice) > 0) {
      const operationKey = String(req.body.stockPurchaseId || `stock-add:${product._id}:${product.updatedAt.getTime()}`);
      await Expense.findOneAndUpdate(
        { ownerId: req.user.ownerId, sourceKey: operationKey },
        { $setOnInsert: {
          type: 'product_purchase', category: 'Inventory Purchase',
          description: `Additional stock purchase: ${product.name}`, productId: product._id,
          productName: product.name, quantity: addedQty, unitCost: Number(product.purchasePrice),
          amount: Number((addedQty * Number(product.purchasePrice)).toFixed(2)),
          sourceKey: operationKey, ownerId: req.user.ownerId
        } },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
    }
    res.json(product);
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ message: 'Product code or barcode already exists in your store' });
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

router.delete('/:id', auth, async (req, res) => {
  try {
    if (req.user.role !== 'owner') return res.status(403).json({ message: 'Only owners can delete products' });
    const product = await Product.findOne({ _id: req.params.id, ownerId: req.user.ownerId });
    if (!product) return res.status(404).json({ message: 'Product not found' });
    await Product.findByIdAndDelete(req.params.id);
    res.json({ message: 'Product deleted successfully' });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

module.exports = router;
