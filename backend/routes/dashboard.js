const express = require('express');
const router = express.Router();
const Sale = require('../models/Sale');
const Product = require('../models/Product');
const Expense = require('../models/Expense');
const Customer = require('../models/Customer');
const auth = require('../middleware/auth');
const mongoose = require('mongoose');
const { reconcileOpeningStockExpenses } = require('../services/inventoryExpenseService');

// @route GET /api/dashboard/stats
router.get('/stats', auth, async (req, res) => {
  if (req.user.role !== 'owner') return res.status(403).json({ message: 'Owner access only.' });
  try {
    // Fix: convert ownerId to ObjectId for aggregation
    const ownerId = new mongoose.Types.ObjectId(req.user.ownerId);

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    const firstDayOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
    const lastDayOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0, 23, 59, 59, 999);

    const todaySales = await Sale.aggregate([
      { $match: { ownerId, status: 'completed', createdAt: { $gte: today, $lte: todayEnd } } },
      { $group: { _id: null, total: { $sum: '$amountPaid' }, count: { $sum: 1 } } }
    ]);

    const monthlySales = await Sale.aggregate([
      { $match: { ownerId, status: 'completed', createdAt: { $gte: firstDayOfMonth, $lte: lastDayOfMonth } } },
      { $group: { _id: null, total: { $sum: '$amountPaid' }, count: { $sum: 1 } } }
    ]);

    const totalSales = await Sale.aggregate([
      { $match: { ownerId, status: 'completed' } },
      { $group: { _id: null, total: { $sum: '$amountPaid' }, count: { $sum: 1 } } }
    ]);

    console.log('Total agg result:', totalSales);

    const totalProducts = await Product.countDocuments({ ownerId: req.user.ownerId });
    const lowStockProducts = await Product.countDocuments({
      ownerId: req.user.ownerId,
      $expr: { $and: [
        { $gt: ['$stock', 0] },
        { $lte: ['$stock', { $ifNull: ['$lowStockAlert', 5] }] }
      ] }
    });
    const outOfStockProducts = await Product.countDocuments({ ownerId: req.user.ownerId, stock: 0 });

    // Repair any opening-stock expense missed by an earlier product-save request
    // before reading totals. The deterministic expense key prevents duplicates.
    await reconcileOpeningStockExpenses(ownerId);

    // Financial cards are computed from durable transaction records, never from UI state.
    const [expenseTotals, operatingTotals, pendingTotals, cogsRows] = await Promise.all([
      Expense.aggregate([
        { $match: { ownerId } },
        { $group: { _id: null, total: { $sum: '$amount' } } }
      ]),
      Expense.aggregate([
        { $match: { ownerId, type: 'operating' } },
        { $group: { _id: null, total: { $sum: '$amount' } } }
      ]),
      Promise.all([
        Customer.aggregate([
          { $match: { ownerId } },
          { $group: { _id: null, total: { $sum: { $ifNull: ['$balanceDue', 0] } } } }
        ]),
        Sale.aggregate([
          { $match: { ownerId, status: 'completed', customerId: null } },
          { $group: { _id: null, total: { $sum: { $ifNull: ['$balanceDue', 0] } } } }
        ])
      ]),
      Sale.aggregate([
        { $match: { ownerId, status: 'completed' } },
        { $unwind: '$items' },
        { $lookup: { from: 'products', localField: 'items.product', foreignField: '_id', as: 'currentProduct' } },
        { $unwind: { path: '$currentProduct', preserveNullAndEmptyArrays: true } },
        { $group: { _id: null, total: { $sum: { $multiply: [
          { $ifNull: ['$items.costPrice', { $ifNull: ['$currentProduct.purchasePrice', 0] }] },
          '$items.quantity'
        ] } } } }
      ])
    ]);
    const totalExpenses = expenseTotals[0]?.total || 0;
    const operatingExpenses = operatingTotals[0]?.total || 0;
    const costOfGoodsSold = cogsRows[0]?.total || 0;
    const incomeCollected = await Sale.aggregate([
      { $match: { ownerId, status: 'completed' } },
      { $group: { _id: null, total: { $sum: '$amountPaid' } } }
    ]);
    const totalIncomeCollected = incomeCollected[0]?.total || 0;

    res.json({
      today: {
        revenue: todaySales[0]?.total || 0,
        orders: todaySales[0]?.count || 0
      },
      monthly: {
        revenue: monthlySales[0]?.total || 0,
        orders: monthlySales[0]?.count || 0
      },
      total: {
        revenue: totalSales[0]?.total || 0,
        orders: totalSales[0]?.count || 0
      },
      products: {
        total: totalProducts,
        lowStock: lowStockProducts,
        outOfStock: outOfStockProducts
      },
      financial: {
        totalExpenses,
        totalIncome: totalIncomeCollected,
        pendingBalance: (pendingTotals[0][0]?.total || 0) + (pendingTotals[1][0]?.total || 0),
        costOfGoodsSold,
        operatingExpenses,
        netProfit: totalIncomeCollected - costOfGoodsSold - operatingExpenses
      }
    });
  } catch (err) {
    console.error('Stats error:', err.message);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// @route GET /api/dashboard/monthly-chart
router.get('/monthly-chart', auth, async (req, res) => {
  if (req.user.role !== 'owner') return res.status(403).json({ message: 'Owner access only.' });
  try {
    const ownerId = new mongoose.Types.ObjectId(req.user.ownerId);
    const months = [];

    for (let i = 11; i >= 0; i--) {
      const date = new Date();
      date.setMonth(date.getMonth() - i);
      const start = new Date(date.getFullYear(), date.getMonth(), 1);
      const end = new Date(date.getFullYear(), date.getMonth() + 1, 0, 23, 59, 59, 999);

      const result = await Sale.aggregate([
        { $match: { ownerId, status: 'completed', createdAt: { $gte: start, $lte: end } } },
        { $group: { _id: null, total: { $sum: '$amountPaid' }, count: { $sum: 1 } } }
      ]);

      months.push({
        month: start.toLocaleString('default', { month: 'short', year: 'numeric' }),
        revenue: result[0]?.total || 0,
        orders: result[0]?.count || 0
      });
    }

    res.json(months);
  } catch (err) {
    console.error('Monthly chart error:', err.message);
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// @route GET /api/dashboard/top-products?page=1&limit=5
// Rank distinct products using completed sale line items. Read the existing
// sale snapshots so older bills remain visible even if a product was renamed/deleted.
router.get('/top-products', auth, async (req, res) => {
  if (req.user.role !== 'owner') return res.status(403).json({ message: 'Owner access only.' });
  try {
    const page = Math.max(1, Math.floor(Number(req.query.page) || 1));
    const limit = Math.min(50, Math.max(1, Math.floor(Number(req.query.limit) || 5)));
    const ownerId = new mongoose.Types.ObjectId(req.user.ownerId);
    const completedSales = await Sale.find({ ownerId, status: 'completed' })
      .select('items')
      .sort({ createdAt: -1, _id: -1 })
      .lean();

    const grouped = new Map();
    for (const sale of completedSales) {
      for (const item of (Array.isArray(sale.items) ? sale.items : [])) {
        const productId = item.product ? String(item.product) : '';
        const productName = String(item.productName || item.name || 'Unknown Product').trim();
        const key = productId || productName.toLowerCase();
        const quantity = Number(item.quantity) || 0;
        const lineAmount = Number.isFinite(Number(item.subtotal))
          ? Number(item.subtotal)
          : quantity * (Number(item.unitPrice) || 0);
        if (!grouped.has(key)) grouped.set(key, { _id: productId || key, productName, totalQuantity: 0, totalRevenue: 0 });
        const row = grouped.get(key);
        row.totalQuantity += quantity;
        row.totalRevenue += lineAmount;
      }
    }
    const ranked = Array.from(grouped.values()).sort((a, b) =>
      b.totalQuantity - a.totalQuantity || b.totalRevenue - a.totalRevenue || a.productName.localeCompare(b.productName)
    );
    const total = ranked.length;
    const products = ranked.slice((page - 1) * limit, page * limit);
    res.json({ products, total, page, totalPages: Math.ceil(total / limit) });
  } catch (err) {
    console.error('Top products error:', err);
    res.status(500).json({ message: 'Could not load top products.', error: err.message });
  }
});

// @route GET /api/dashboard/recent-sales?page=1&limit=5
// Latest completed sale line-items, preserving the product-name snapshot stored on each bill.
router.get('/recent-sales', auth, async (req, res) => {
  if (req.user.role !== 'owner') return res.status(403).json({ message: 'Owner access only.' });
  try {
    const page = Math.max(1, Math.floor(Number(req.query.page) || 1));
    const limit = Math.min(50, Math.max(1, Math.floor(Number(req.query.limit) || 5)));
    const ownerId = new mongoose.Types.ObjectId(req.user.ownerId);
    const completedSales = await Sale.find({ ownerId, status: 'completed' })
      .select('saleNumber items createdAt')
      .sort({ createdAt: -1, _id: -1 })
      .lean();

    const rows = [];
    for (const sale of completedSales) {
      for (const item of (Array.isArray(sale.items) ? sale.items : [])) {
        const quantity = Number(item.quantity) || 0;
        const amount = Number.isFinite(Number(item.subtotal))
          ? Number(item.subtotal)
          : quantity * (Number(item.unitPrice) || 0);
        rows.push({
          _id: `${sale._id}-${item._id || item.product || rows.length}`,
          saleId: sale._id,
          saleNumber: sale.saleNumber || '',
          productName: item.productName || item.name || '—',
          quantity,
          amount,
          createdAt: sale.createdAt
        });
      }
    }
    rows.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    const total = rows.length;
    const sales = rows.slice((page - 1) * limit, page * limit);
    res.json({ sales, total, page, totalPages: Math.ceil(total / limit) });
  } catch (err) {
    console.error('Recent sales error:', err);
    res.status(500).json({ message: 'Could not load recent sales.', error: err.message });
  }
});

// @route GET /api/dashboard/low-stock?page=1&limit=5
// Use the same owner-scoped product collection as Inventory and apply the configured
// threshold in JavaScript so legacy documents without lowStockAlert use the model default.
router.get('/low-stock', auth, async (req, res) => {
  if (req.user.role !== 'owner') return res.status(403).json({ message: 'Owner access only.' });
  try {
    const page = Math.max(1, Math.floor(Number(req.query.page) || 1));
    const limit = Math.min(50, Math.max(1, Math.floor(Number(req.query.limit) || 5)));
    const productsInStore = await Product.find({ ownerId: req.user.ownerId })
      .select('name stock lowStockAlert')
      .lean();
    const lowStockProducts = productsInStore
      .filter(product => {
        const stock = Number(product.stock) || 0;
        const alertLevel = product.lowStockAlert == null ? 5 : Number(product.lowStockAlert);
        return Number.isFinite(alertLevel) && stock <= alertLevel;
      })
      .sort((a, b) => (Number(a.stock) || 0) - (Number(b.stock) || 0) || String(a.name || '').localeCompare(String(b.name || '')) || String(a._id).localeCompare(String(b._id)));
    const total = lowStockProducts.length;
    const pagedProducts = lowStockProducts.slice((page - 1) * limit, page * limit);
    res.json({ products: pagedProducts, total, page, totalPages: Math.ceil(total / limit) });
  } catch (err) {
    console.error('Low stock error:', err);
    res.status(500).json({ message: 'Could not load low-stock products.', error: err.message });
  }
});

module.exports = router;