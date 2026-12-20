const express = require('express');
const router = express.Router();
const Sale = require('../models/Sale');
const Customer = require('../models/Customer');
const Expense = require('../models/Expense');
const auth = require('../middleware/auth');

const IST = '+05:30';
const dayStart = value => new Date(`${value}T00:00:00${IST}`);
const dayEnd = value => new Date(`${value}T23:59:59.999${IST}`);
const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) && !Number.isNaN(dayStart(value).getTime());
const money = value => Math.round((Number(value) || 0) * 100) / 100;
const methodKey = method => ['cash', 'upi', 'card'].includes(String(method || '').toLowerCase()) ? String(method).toLowerCase() : 'other';
const inRange = (date, start, end) => date >= start && date <= end;
const dayKey = date => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
const monthKey = date => dayKey(date).slice(0, 7);

router.use(auth, (req, res, next) => req.user.role === 'owner' ? next() : res.status(403).json({ message: 'Owner access only.' }));

// All collection values are derived from the payment subdocuments, not bill totals.
// Legacy bills without payment subdocuments use amountPaid/paymentMethod/createdAt as a fallback.
router.get('/ledger', async (req, res) => {
  try {
    const { startDate, endDate, method, staffId, customerId, status } = req.query;
    if (!validDate(startDate) || !validDate(endDate) || startDate > endDate) return res.status(400).json({ message: 'Select a valid date range.' });
    if (method && !['cash', 'upi', 'card', 'other'].includes(method)) return res.status(400).json({ message: 'Invalid payment method.' });
    const start = dayStart(startDate), end = dayEnd(endDate);
    const sales = await Sale.find({ ownerId: req.user.ownerId }).sort({ createdAt: 1 }).lean();
    const ledger = [];
    for (const sale of sales) {
      if (sale.status !== 'completed') continue;
      let payments = Array.isArray(sale.payments) ? sale.payments : [];
      if (!payments.length && Number(sale.amountPaid || 0) > 0) payments = [{ amount: sale.amountPaid, method: sale.paymentMethod || 'cash', paidAt: sale.createdAt, legacy: true }];
      for (const payment of payments) {
        const paidAt = new Date(payment.paidAt || sale.createdAt);
        const key = methodKey(payment.method);
        if (!Number.isFinite(paidAt.getTime()) || !inRange(paidAt, start, end)) continue;
        if (method && key !== method) continue;
        if (staffId && String(payment.receivedBy || sale.createdBy) !== String(staffId)) continue;
        if (customerId && String(sale.customerId || '') !== String(customerId)) continue;
        if (status && sale.paymentStatus !== status) continue;
        ledger.push({
          _id: `${sale._id}-${payment._id || paidAt.getTime()}-${ledger.length}`,
          saleId: sale._id, saleNumber: sale.saleNumber, customerId: sale.customerId,
          customerCode: sale.customerCode || '', customerName: sale.customerName,
          customerPhone: sale.customerPhone || '', billDate: sale.createdAt, paidAt,
          method: key, amount: money(payment.amount), billAmount: money(sale.totalAmount),
          billBalance: money(sale.balanceDue), staffName: payment.receivedByName || sale.createdByName || 'Owner',
          staffId: String(payment.receivedBy || sale.createdBy || ''), receivedBy: payment.receivedByName || sale.createdByName || 'Owner',
          notes: payment.notes || '', legacy: Boolean(payment.legacy)
        });
      }
    }
    ledger.sort((a, b) => new Date(b.paidAt) - new Date(a.paidAt));
    const totals = { cash: 0, upi: 0, card: 0, other: 0, transactions: ledger.length };
    ledger.forEach(row => { totals[row.method] += row.amount; });
    Object.keys(totals).forEach(key => { if (key !== 'transactions') totals[key] = money(totals[key]); });
    const bills = sales.filter(s => s.status === 'completed' && inRange(new Date(s.createdAt), start, end));
    const newPending = bills.reduce((sum, s) => sum + Math.max(0, Number(s.totalAmount || 0) - Math.max(0, Number(s.amountPaid || 0) - Number(s.previousBalance || 0))), 0);
    const pendingReceived = ledger.filter(row => new Date(row.billDate) < start).reduce((sum, row) => sum + Number(row.amount || 0), 0);
    const customers = await Customer.find({ ownerId: req.user.ownerId }).select('name phone balanceDue').lean();
    const currentOutstanding = customers.reduce((sum, c) => sum + Math.max(0, Number(c.balanceDue || 0)), 0);
    const expenseDocs = await Expense.find({ ownerId: req.user.ownerId, expenseDate: { $gte: start, $lte: end } }).lean();
    const expenses = expenseDocs.reduce((sum, e) => sum + Number(e.amount || 0), 0);
    const paymentRows = ledger.map(row => ({ ...row, date: dayKey(new Date(row.paidAt)) }));
    res.json({ startDate, endDate, totals, transactions: paymentRows, bills: bills.length, newPending: money(newPending), pendingReceived: money(pendingReceived), currentOutstanding: money(currentOutstanding), expenses: money(expenses), customersWithBalance: customers.filter(c => Number(c.balanceDue || 0) > 0).length });
  } catch (error) { console.error('Report ledger error:', error.message); res.status(500).json({ message: 'Could not generate payment report.' }); }
});

router.get('/customers-outstanding', async (req, res) => {
  try {
    const customers = await Customer.find({ ownerId: req.user.ownerId, balanceDue: { $gt: 0 } }).select('customerCode name phone totalBilled totalPaid balanceDue createdAt').sort({ balanceDue: -1 }).lean();
    const ids = customers.map(c => c._id);
    const bills = await Sale.find({ ownerId: req.user.ownerId, customerId: { $in: ids }, status: 'completed' }).select('customerId createdAt balanceDue saleNumber').sort({ createdAt: 1 }).lean();
    const mapped = customers.map(c => {
      const own = bills.filter(b => String(b.customerId) === String(c._id) && Number(b.balanceDue || 0) > 0);
      return { ...c, pendingBills: own.length, oldestPendingDate: own[0]?.createdAt || null, lastPaymentDate: null };
    });
    res.json({ customers: mapped, totalOutstanding: money(mapped.reduce((s, c) => s + Number(c.balanceDue || 0), 0)), totalCustomers: mapped.length });
  } catch (error) { res.status(500).json({ message: 'Could not load outstanding customers.' }); }
});

router.get('/staff', async (req, res) => {
  try {
    const sales = await Sale.find({ ownerId: req.user.ownerId, status: 'completed' }).lean();
    const map = new Map();
    const getRow = (id, name) => {
      if (!map.has(id)) map.set(id, { staffId: id, name: name || 'Owner', bills: 0, sales: 0, cash: 0, upi: 0, card: 0, other: 0, pendingCreated: 0 });
      return map.get(id);
    };
    sales.forEach(s => {
      const creatorId = String(s.createdBy || 'owner');
      const creator = getRow(creatorId, s.createdByName || 'Owner');
      creator.bills += 1; creator.sales += Number(s.totalAmount || 0);
      creator.pendingCreated += Math.max(0, Number(s.totalAmount || 0) - Math.max(0, Number(s.amountPaid || 0) - Number(s.previousBalance || 0)));
      let payments = s.payments?.length ? s.payments : (Number(s.amountPaid || 0) > 0 ? [{ amount: s.amountPaid, method: s.paymentMethod, receivedBy: s.createdBy, receivedByName: s.createdByName }] : []);
      payments.forEach(p => { const recipient = getRow(String(p.receivedBy || s.createdBy || 'owner'), p.receivedByName || s.createdByName || 'Owner'); recipient[methodKey(p.method)] += Number(p.amount || 0); });
    });
    res.json([...map.values()].map(r => ({ ...r, totalCollection: money(r.cash + r.upi + r.card + r.other), sales: money(r.sales), pendingCreated: money(r.pendingCreated) })));
  } catch (error) { res.status(500).json({ message: 'Could not load staff collection report.' }); }
});
module.exports = router;
