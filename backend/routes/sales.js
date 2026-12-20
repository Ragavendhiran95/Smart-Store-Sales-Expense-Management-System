const express = require('express');
const router = express.Router();
const Sale = require('../models/Sale');
const Customer = require('../models/Customer');
const Product = require('../models/Product');
const User = require('../models/User');
const auth = require('../middleware/auth');
const sfService = require('../services/salesforceService');
const { nextCustomerCode } = require('../services/customerIdService');

// @route GET /api/sales
// @desc  Get all sales
router.get('/', auth, async (req, res) => {
  if (req.user.role !== 'owner') return res.status(403).json({ message: 'Staff cannot access bill history.' });
  try {
    const { startDate, endDate, status } = req.query;
    const page = Math.max(1, Math.floor(Number(req.query.page) || 1));
    const limit = Math.min(100, Math.max(1, Math.floor(Number(req.query.limit) || 20)));
    const query = { ownerId: req.user.ownerId };

    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) { const parsedStart = new Date(startDate); if (Number.isNaN(parsedStart.getTime())) return res.status(400).json({ message: 'Invalid startDate.' }); query.createdAt.$gte = parsedStart; }
      if (endDate) {
        const end = new Date(endDate);
        if (Number.isNaN(end.getTime())) return res.status(400).json({ message: 'Invalid endDate.' });
        end.setHours(23, 59, 59, 999);
        query.createdAt.$lte = end;
      }
    }

    if (status) { if (!['completed', 'pending', 'cancelled', 'returned'].includes(status)) return res.status(400).json({ message: 'Invalid status filter.' }); query.status = status; }

    const total = await Sale.countDocuments(query);
    const sales = await Sale.find(query)
      .populate('createdBy', 'name')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit);

    res.json({ sales, total, page: parseInt(page), totalPages: Math.ceil(total / limit) });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});


// Customer-wise sales summary. Financial totals use completed bills only;
// customer.balanceDue is the canonical aggregate to avoid re-counting carry-forward balances.
router.get('/customers/summary', auth, async (req, res) => {
  if (req.user.role !== 'owner') return res.status(403).json({ message: 'Owner access only.' });
  try {
    const { startDate, endDate, status } = req.query;
    const query = { ownerId: req.user.ownerId };
    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) { const parsedStart = new Date(startDate); if (Number.isNaN(parsedStart.getTime())) return res.status(400).json({ message: 'Invalid startDate.' }); query.createdAt.$gte = parsedStart; }
      if (endDate) {
        const end = new Date(endDate);
        if (Number.isNaN(end.getTime())) return res.status(400).json({ message: 'Invalid endDate.' });
        end.setHours(23, 59, 59, 999);
        query.createdAt.$lte = end;
      }
    }
    if (status) query.status = status;

    const sales = await Sale.find(query).sort({ createdAt: -1 }).lean();
    const customerIds = [...new Set(sales.map(s => s.customerId).filter(Boolean).map(String))];
    const customers = await Customer.find({ _id: { $in: customerIds }, ownerId: req.user.ownerId })
      .select('customerCode name phone totalBilled totalPaid balanceDue').lean();
    const customerMap = new Map(customers.map(c => [String(c._id), c]));
    const groups = new Map();

    for (const sale of sales) {
      // Legacy bills without customerId are grouped by their normalized mobile/name.
      const key = sale.customerId ? String(sale.customerId)
        : `legacy:${String(sale.customerPhone || '').replace(/\D/g, '') || String(sale.customerName || 'walk-in').trim().toLowerCase()}`;
      if (!groups.has(key)) {
        const customer = sale.customerId ? customerMap.get(String(sale.customerId)) : null;
        groups.set(key, {
          customerId: sale.customerId || null,
          customerCode: customer?.customerCode || sale.customerCode || '',
          customerName: customer?.name || sale.customerName || 'Walk-in Customer',
          mobileNumber: customer?.phone || sale.customerPhone || '',
          totalBills: 0, totalSalesAmount: 0, totalPaidAmount: 0, cashPaid: 0, upiPaid: 0, cardPaid: 0,
          outstandingBalance: Number(customer?.balanceDue || 0),
          latestBillAt: sale.createdAt, latestPaymentAt: null
        });
      }
      const group = groups.get(key);
      group.totalBills += 1;
      if (sale.status === 'completed') {
        group.totalSalesAmount += Number(sale.totalAmount || 0);
        // Sum recorded payments on completed invoices; carry-forward balance is not added again.
        group.totalPaidAmount += Number(sale.amountPaid || 0);
        const paymentRows = Array.isArray(sale.payments) && sale.payments.length
          ? sale.payments
          : (Number(sale.amountPaid || 0) > 0 ? [{ amount: sale.amountPaid, method: sale.paymentMethod || 'cash', paidAt: sale.createdAt }] : []);
        for (const payment of paymentRows) {
          const method = String(payment.method || 'cash').toLowerCase().replace(/[ -]/g, '_');
          const amount = Number(payment.amount || 0);
          if (method === 'cash') group.cashPaid += amount;
          else if (method === 'upi') group.upiPaid += amount;
          else if (method === 'card') group.cardPaid += amount;
          if (payment.paidAt && (!group.latestPaymentAt || new Date(payment.paidAt) > new Date(group.latestPaymentAt))) group.latestPaymentAt = payment.paidAt;
        }
      }
      if (new Date(sale.createdAt) > new Date(group.latestBillAt)) group.latestBillAt = sale.createdAt;
    }

    const result = [...groups.values()].map(group => {
      if (!group.customerId) {
        group.outstandingBalance = sales.filter(s =>
          !s.customerId && (String(s.customerPhone || '').replace(/\D/g, '') || String(s.customerName || 'walk-in').trim().toLowerCase()) ===
          (group.mobileNumber.replace(/\D/g, '') || group.customerName.trim().toLowerCase())
        ).filter(s => s.status === 'completed').reduce((sum, s) => sum + Number(s.balanceDue || 0), 0);
      }
      return group;
    }).sort((a, b) => new Date(b.latestBillAt) - new Date(a.latestBillAt));

    res.json({ customers: result, total: result.length });
  } catch (err) {
    res.status(500).json({ message: 'Could not load customer sales summary', error: err.message });
  }
});

// Today's collection summary uses India business-day boundaries (Asia/Kolkata).
router.get('/today/collection-summary', auth, async (req, res) => {
  if (req.user.role !== 'owner') return res.status(403).json({ message: 'Owner access only.' });
  try {
    const now = new Date();
    const indiaDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
    const start = new Date(`${indiaDate}T00:00:00+05:30`);
    const end = new Date(`${indiaDate}T23:59:59.999+05:30`);
    const rows = await Sale.find({
      ownerId: req.user.ownerId,
      status: 'completed',
      $or: [
        { createdAt: { $gte: start, $lte: end } },
        { 'payments.paidAt': { $gte: start, $lte: end } }
      ]
    }).select('createdAt totalAmount amountPaid balanceDue paymentMethod payments status').lean();

    let cash = 0, upi = 0, card = 0, other = 0, pending = 0, bills = 0;
    for (const sale of rows) {
      const createdToday = sale.createdAt >= start && sale.createdAt <= end;
      if (createdToday) { bills += 1; pending += Number(sale.balanceDue || 0); }
      const payments = Array.isArray(sale.payments) && sale.payments.length
        ? sale.payments.filter(p => { const d = p.paidAt ? new Date(p.paidAt) : (createdToday ? new Date(sale.createdAt) : null); return d && d >= start && d <= end; })
        : (createdToday && Number(sale.amountPaid || 0) > 0 ? [{ amount: sale.amountPaid, method: sale.paymentMethod || 'cash' }] : []);
      for (const payment of payments) {
        const amount = Number(payment.amount || 0);
        const method = String(payment.method || 'cash').toLowerCase().replace(/[ -]/g, '_');
        if (method === 'cash') cash += amount;
        else if (method === 'upi') upi += amount;
        else if (method === 'card') card += amount;
        else other += amount;
      }
    }
    res.json({ date: indiaDate, cash, upi, card, other, totalCollected: cash + upi + card + other, pending, bills });
  } catch (err) {
    res.status(500).json({ message: "Could not load today's collection summary", error: err.message });
  }
});

// All bills and payment history for one customer.
router.get('/customers/:customerId/history', auth, async (req, res) => {
  if (req.user.role !== 'owner') return res.status(403).json({ message: 'Owner access only.' });
  try {
    if (!require('mongoose').Types.ObjectId.isValid(req.params.customerId)) {
      return res.status(400).json({ message: 'Invalid customer ID' });
    }
    const customer = await Customer.findOne({ _id: req.params.customerId, ownerId: req.user.ownerId })
      .select('customerCode name phone email address totalBilled totalPaid balanceDue createdAt').lean();
    if (!customer) return res.status(404).json({ message: 'Customer not found' });

    const bills = await Sale.find({
      ownerId: req.user.ownerId, customerId: customer._id
    }).sort({ createdAt: -1 }).lean();

    const completedBills = bills.filter(b => b.status === 'completed');
    const totalPurchaseAmount = completedBills.reduce((sum, b) => sum + Number(b.totalAmount || 0), 0);
    const totalPaidAmount = Number(customer.totalPaid || completedBills.reduce((sum, b) => sum + Number(b.amountPaid || 0), 0));

    res.json({
      customer,
      summary: {
        totalBills: completedBills.length,
        totalPurchaseAmount,
        totalPaidAmount,
        cashPaid: completedBills.reduce((sum, b) => sum + (b.payments?.length ? b.payments.filter(p => String(p.method || '').toLowerCase() === 'cash').reduce((n, p) => n + Number(p.amount || 0), 0) : (String(b.paymentMethod || 'cash').toLowerCase() === 'cash' ? Number(b.amountPaid || 0) : 0)), 0),
        upiPaid: completedBills.reduce((sum, b) => sum + (b.payments?.length ? b.payments.filter(p => String(p.method || '').toLowerCase() === 'upi').reduce((n, p) => n + Number(p.amount || 0), 0) : (String(b.paymentMethod || '').toLowerCase() === 'upi' ? Number(b.amountPaid || 0) : 0)), 0),
        cardPaid: completedBills.reduce((sum, b) => sum + (b.payments?.length ? b.payments.filter(p => String(p.method || '').toLowerCase() === 'card').reduce((n, p) => n + Number(p.amount || 0), 0) : (String(b.paymentMethod || '').toLowerCase() === 'card' ? Number(b.amountPaid || 0) : 0)), 0),
        otherPaid: completedBills.reduce((sum, b) => sum + (b.payments?.length ? b.payments.filter(p => !['cash', 'upi', 'card'].includes(String(p.method || '').toLowerCase())).reduce((n, p) => n + Number(p.amount || 0), 0) : (!['cash', 'upi', 'card'].includes(String(b.paymentMethod || '').toLowerCase()) ? Number(b.amountPaid || 0) : 0)), 0),
        // Use the customer-level aggregate. Do not sum previousBalance or invoice balances,
        // because those are carry-forward snapshots and would double-count debt.
        totalOutstandingBalance: Number(customer.balanceDue || 0)
      },
      bills
    });
  } catch (err) {
    res.status(500).json({ message: 'Could not load customer bill history', error: err.message });
  }
});

// @route GET /api/sales/:id
// @desc  Get single sale
router.get('/:id', auth, async (req, res) => {
  if (req.user.role !== 'owner') return res.status(403).json({ message: 'Staff cannot view saved bills.' });
  try {
    const sale = await Sale.findOne({ _id: req.params.id, ownerId: req.user.ownerId })
      .populate('createdBy', 'name');

    if (!sale) return res.status(404).json({ message: 'Sale not found' });
    res.json(sale);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// @route POST /api/sales
// @desc  Create new sale (auto-deducts stock)
router.post('/', auth, async (req, res) => {
  try {
    const { requestId, customerName, customerPhone, customerEmail, customerAddress, customerId, amountPaid, items, discount, tax, paymentMethod, notes } = req.body;

    // A client bill ID is an idempotency key: retries return the original invoice.
    if (requestId) {
      const existingSale = await Sale.findOne({ requestId, ownerId: req.user.ownerId, createdBy: req.user.id });
      if (existingSale) return res.status(200).json(existingSale);
    }

    if (!items || items.length === 0) {
      return res.status(400).json({ message: 'Sale must have at least one item' });
    }

    // Validate each distinct product once; repeated rows must be added together.
    const saleItems = [];
    const requestedByProduct = new Map();
    let subtotal = 0;

    for (const item of items) {
      const qty = Number(item.quantity);
      if (!Number.isFinite(qty) || qty <= 0) {
        return res.status(400).json({ message: 'Every item quantity must be greater than zero' });
      }
      requestedByProduct.set(String(item.product), (requestedByProduct.get(String(item.product)) || 0) + qty);
    }

    const productCache = new Map();
    for (const [productId, requestedQty] of requestedByProduct.entries()) {
      const product = await Product.findOne({ _id: productId, ownerId: req.user.ownerId });
      if (!product) return res.status(404).json({ message: `Product not found: ${productId}` });
      const supportsFractions = ['Weight', 'Volume'].includes(product.unitType);
      if (!supportsFractions && !Number.isInteger(requestedQty)) {
        return res.status(400).json({ message: `${product.name} is sold in whole ${product.unit || 'units'} only` });
      }
      if (product.stock < requestedQty) {
        return res.status(400).json({ message: `Insufficient stock for ${product.name}. Available: ${product.stock}` });
      }
      productCache.set(productId, product);
    }

    for (const item of items) {
      const product = productCache.get(String(item.product));
      const itemSubtotal = product.price * Number(item.quantity);
      subtotal += itemSubtotal;
      saleItems.push({ product: product._id, productName: product.name, quantity: Number(item.quantity), unitPrice: product.price, costPrice: Number(product.purchasePrice || 0), subtotal: itemSubtotal });
    }

    const discountAmt = Number(discount || 0);
    const taxAmt = Number(tax || 0);
    if (!Number.isFinite(discountAmt) || !Number.isFinite(taxAmt) || discountAmt < 0 || taxAmt < 0 || discountAmt > subtotal) return res.status(400).json({ message: 'Invalid discount or tax amount' });
    const totalAmount = Math.max(0, subtotal - discountAmt + taxAmt);

    let customer = null;
    const cleanName = String(customerName || '').trim();
    // Normalize mobile to digits only and always look it up before considering creation.
    const cleanPhone = String(customerPhone || '').replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
    if (cleanName && cleanName.toLowerCase() !== 'walk-in customer') {
      if (cleanPhone) {
        customer = await Customer.findOne({ ownerId: req.user.ownerId, phone: cleanPhone });
      }
      if (!customer && customerId) {
        customer = await Customer.findOne({ _id: customerId, ownerId: req.user.ownerId });
      }
      if (!customer && !cleanPhone) {
        customer = await Customer.findOne({ ownerId: req.user.ownerId, name: cleanName });
      }

      if (!customer) {
        // Atomic global sequence guarantees unique, permanent IDs under concurrent billing.
        const customerCode = await nextCustomerCode();
        customer = new Customer({
          customerCode,
          name: cleanName,
          phone: cleanPhone,
          email: customerEmail || '',
          address: customerAddress || '',
          ownerId: req.user.ownerId
        });
        try {
          await customer.save();
        } catch (createError) {
          // If another request registered this mobile at the same time, reuse that profile.
          if (createError.code === 11000 && cleanPhone) {
            customer = await Customer.findOne({ ownerId: req.user.ownerId, phone: cleanPhone });
            if (!customer) throw createError;
          } else {
            throw createError;
          }
        }
      }

      // Keep the original ID; update only profile fields supplied by this bill.
      if (customerEmail) customer.email = customerEmail;
      if (customerAddress) customer.address = customerAddress;
      if (cleanPhone && !customer.phone) customer.phone = cleanPhone;
      if (customer.isNew || customer.isModified()) await customer.save();
    }
    const previousBalance = customer ? Number(customer.balanceDue || 0) : 0;
    const payableAmount = previousBalance + totalAmount;
    const paid = amountPaid === undefined || amountPaid === null || amountPaid === '' ? payableAmount : Number(amountPaid);
    if (!Number.isFinite(paid) || paid < 0 || paid > payableAmount) return res.status(400).json({ message: 'Amount paid must be between zero and the total payable amount' });
    const newBalance = Math.max(0, payableAmount - paid);
    const sale = new Sale({
      requestId: requestId ? String(requestId) : undefined,
      customerName: cleanName || 'Walk-in Customer',
      customerId: customer?._id || null,
      customerCode: customer?.customerCode || '',
      customerPhone: cleanPhone,
      previousBalance,
      amountPaid: paid,
      payments: paid > 0 ? [{ amount: paid, method: paymentMethod || 'cash', notes: notes || '', paidAt: new Date(), receivedBy: req.user.id, receivedByName: req.user.name || '', receivedByRole: req.user.role || '' }] : [],
      // Store this invoice's outstanding amount only. Customer.balanceDue remains the aggregate across invoices.
      balanceDue: Math.max(0, totalAmount - Math.max(0, paid - previousBalance)),
      paymentStatus: Math.max(0, totalAmount - Math.max(0, paid - previousBalance)) <= 0 ? 'paid' : (paid > 0 ? 'partial' : 'unpaid'),
      items: saleItems,
      subtotal,
      discount: discountAmt,
      tax: taxAmt,
      totalAmount,
      paymentMethod: paymentMethod || 'cash',
      notes: notes || '',
      status: 'completed',
      createdBy: req.user.id,
      createdByStaffId: req.user.role === 'staff' ? (req.user.staffId || '') : '',
      createdByName: req.user.name || '',
      createdByEmail: req.user.email || '',
      ownerId: req.user.ownerId
    });

    await sale.save();
    if (customer) {
      customer.totalBilled = Number(customer.totalBilled || 0) + totalAmount;
      customer.totalPaid = Number(customer.totalPaid || 0) + paid;
      customer.balanceDue = newBalance;
      await customer.save();
    }

    // Deduct stock once per product, after the sale has been saved successfully.
    const deductedProducts = [];
    for (const [productId, requestedQty] of requestedByProduct.entries()) {
      const updatedProduct = await Product.findOneAndUpdate(
        { _id: productId, ownerId: req.user.ownerId, stock: { $gte: requestedQty } },
        { $inc: { stock: -requestedQty } },
        { new: true }
      );
      if (!updatedProduct) {
        // Prevent a concurrent checkout from silently pushing inventory below zero.
        for (const reserved of deductedProducts) {
          await Product.findOneAndUpdate({ _id: reserved.id, ownerId: req.user.ownerId }, { $inc: { stock: reserved.quantity } });
        }
        await Sale.deleteOne({ _id: sale._id });
        if (customer) {
          customer.totalBilled = Math.max(0, Number(customer.totalBilled || 0) - totalAmount);
          customer.totalPaid = Math.max(0, Number(customer.totalPaid || 0) - paid);
          customer.balanceDue = previousBalance;
          await customer.save();
        }
        return res.status(409).json({ message: 'Stock changed while completing this bill. Refresh inventory and try again.' });
      }
      deductedProducts.push({ id: productId, quantity: requestedQty });
    }

    // Auto-sync to Salesforce if credentials configured (non-blocking)
    if (process.env.SF_CLIENT_ID && process.env.SF_USERNAME && process.env.SF_PASSWORD) {
      try {
        const owner = await User.findById(req.user.ownerId);
        const syncResult = await sfService.pushSaleToSalesforce(sale, owner?.storeName || 'Store');
        if (syncResult.success) {
          sale.sfSynced = true;
          sale.sfOpportunityId = syncResult.opportunityId;
          await sale.save();
          console.log(`✅ Auto-synced to Salesforce: ${sale.saleNumber}`);
        }
      } catch (sfErr) {
        // SF sync failure should NOT fail the sale
        console.error('⚠️ Salesforce auto-sync failed (sale saved locally):', sfErr.message);
      }
    }

    res.status(201).json(sale);
  } catch (err) {
    if (err.code === 11000 && req.body.requestId) {
      const existing = await Sale.findOne({ requestId: req.body.requestId, ownerId: req.user.ownerId, createdBy: req.user.id });
      if (existing) return res.status(200).json(existing);
    }
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});

// Record a later customer payment against one completed bill.
router.post('/:id/payments', auth, async (req, res) => {
  try {
    const sale = await Sale.findOne({ _id: req.params.id, ownerId: req.user.ownerId, status: 'completed' });
    if (!sale) return res.status(404).json({ message: 'Completed bill not found' });
    const amount = Number(req.body.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > Number(sale.balanceDue || 0)) {
      return res.status(400).json({ message: 'Payment must be greater than zero and no more than this bill balance' });
    }
    const paymentKey = String(req.body.paymentId || '').trim();
    if (!paymentKey) return res.status(400).json({ message: 'A unique paymentId is required to prevent duplicate payment entries' });
    if ((sale.payments || []).some(p => p.notes === `payment-id:${paymentKey}`)) return res.json(sale);
    const paidAt = req.body.paidAt ? new Date(req.body.paidAt) : new Date();
    if (Number.isNaN(paidAt.getTime())) return res.status(400).json({ message: 'Invalid payment date.' });
    const method = String(req.body.method || 'cash').toLowerCase();
    if (!['cash', 'upi', 'card', 'bank_transfer', 'other'].includes(method)) return res.status(400).json({ message: 'Invalid payment method.' });
    sale.payments.push({ amount, method, notes: `payment-id:${paymentKey}${req.body.notes ? ` | ${String(req.body.notes).slice(0, 200)}` : ''}`, paidAt, receivedBy: req.user.id, receivedByName: req.user.name || '', receivedByRole: req.user.role || '' });
    sale.amountPaid = Number(sale.amountPaid || 0) + amount;
    sale.balanceDue = Math.max(0, Number(sale.balanceDue || 0) - amount);
    sale.paymentStatus = sale.balanceDue <= 0 ? 'paid' : 'partial';
    await sale.save();
    if (sale.customerId) {
      await Customer.updateOne({ _id: sale.customerId, ownerId: req.user.ownerId }, { $inc: { totalPaid: amount, balanceDue: -amount } });
      // Clamp any legacy floating-point / stale negative balance.
      await Customer.updateOne({ _id: sale.customerId, ownerId: req.user.ownerId, balanceDue: { $lt: 0 } }, { $set: { balanceDue: 0 } });
    }
    res.json(sale);
  } catch (err) { res.status(500).json({ message: 'Could not record payment', error: err.message }); }
});

// @route PUT /api/sales/:id/cancel
// @desc  Cancel a sale (restores stock)
router.put('/:id/cancel', auth, async (req, res) => {
  try {
    if (req.user.role !== 'owner') {
      return res.status(403).json({ message: 'Only owners can cancel sales' });
    }

    const sale = await Sale.findOne({ _id: req.params.id, ownerId: req.user.ownerId });
    if (!sale) return res.status(404).json({ message: 'Sale not found' });
    if (sale.status !== 'completed') {
      return res.status(400).json({ message: 'Only completed bills can be cancelled' });
    }

    // Restore stock
    for (const item of sale.items) {
      await Product.findByIdAndUpdate(item.product, {
        $inc: { stock: item.quantity }
      });
    }

    sale.status = 'cancelled';
    await sale.save();
    if (sale.customerId) {
      const customer = await Customer.findOne({ _id: sale.customerId, ownerId: req.user.ownerId });
      if (customer) {
        customer.totalBilled = Math.max(0, Number(customer.totalBilled || 0) - Number(sale.totalAmount || 0));
        customer.balanceDue = Math.max(0, Number(customer.balanceDue || 0) - Number(sale.balanceDue || 0));
        await customer.save();
      }
    }

    res.json({ message: 'Sale cancelled and stock restored', sale });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
});


// Full bill return: restore stock and exclude the returned bill from income/profit.
router.put('/:id/return', auth, async (req, res) => {
  try {
    if (req.user.role !== 'owner') return res.status(403).json({ message: 'Only owners can process returns' });
    const sale = await Sale.findOne({ _id: req.params.id, ownerId: req.user.ownerId });
    if (!sale) return res.status(404).json({ message: 'Sale not found' });
    if (sale.status !== 'completed') return res.status(400).json({ message: 'Only completed bills can be returned' });
    for (const item of sale.items) await Product.updateOne({ _id: item.product, ownerId: req.user.ownerId }, { $inc: { stock: item.quantity } });
    sale.status = 'returned';
    sale.notes = [sale.notes, `Returned: ${req.body.reason || 'Full bill return'}`].filter(Boolean).join(' | ');
    await sale.save();
    if (sale.customerId) {
      const customer = await Customer.findOne({ _id: sale.customerId, ownerId: req.user.ownerId });
      if (customer) {
        customer.totalBilled = Math.max(0, Number(customer.totalBilled || 0) - Number(sale.totalAmount || 0));
        const paidTowardReturnedBill = Math.max(0, Number(sale.amountPaid || 0) - Number(sale.previousBalance || 0));
        customer.totalPaid = Math.max(0, Number(customer.totalPaid || 0) - paidTowardReturnedBill);
        // Sale.balanceDue includes any prior customer debt; restore the balance that existed before this bill.
        customer.balanceDue = Math.max(0, Number(customer.balanceDue || 0) - Number(sale.balanceDue || 0));
        await customer.save();
      }
    }
    res.json({ message: 'Bill returned and stock restored', sale });
  } catch (err) { res.status(500).json({ message: 'Could not return bill', error: err.message }); }
});

module.exports = router;
