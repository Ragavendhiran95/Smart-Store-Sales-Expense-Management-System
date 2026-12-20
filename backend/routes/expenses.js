const express = require('express');
const router = express.Router();
const Expense = require('../models/Expense');
const auth = require('../middleware/auth');

// Manual operating expense entry. sourceKey makes retries idempotent.
router.post('/', auth, async (req, res) => {
  try {
    if (req.user.role !== 'owner') return res.status(403).json({ message: 'Only owners can record expenses' });
    const amount = Number(req.body.amount);
    if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ message: 'Expense amount must be greater than zero' });
    const sourceKey = String(req.body.sourceKey || req.body.expenseId || '').trim();
    if (!sourceKey) return res.status(400).json({ message: 'A unique sourceKey/expenseId is required to prevent duplicate expenses' });
    const existing = await Expense.findOne({ ownerId: req.user.ownerId, sourceKey });
    if (existing) return res.json(existing);
    const expense = await Expense.create({
      type: 'operating', category: req.body.category || 'Operating Expense',
      description: req.body.description || '', amount, sourceKey,
      expenseDate: req.body.expenseDate ? new Date(req.body.expenseDate) : new Date(),
      notes: req.body.notes || '', ownerId: req.user.ownerId
    });
    res.status(201).json(expense);
  } catch (err) {
    if (err.code === 11000) {
      const existing = await Expense.findOne({ ownerId: req.user.ownerId, sourceKey: String(req.body.sourceKey || req.body.expenseId || '') });
      if (existing) return res.json(existing);
    }
    res.status(500).json({ message: 'Could not record expense', error: err.message });
  }
});

router.get('/', auth, async (req, res) => {
  if (req.user.role !== 'owner') return res.status(403).json({ message: 'Owner access only.' });
  try {
    const expenses = await Expense.find({ ownerId: req.user.ownerId }).sort({ expenseDate: -1 }).limit(Math.min(Number(req.query.limit) || 100, 500));
    res.json(expenses);
  } catch (err) { res.status(500).json({ message: 'Could not load expenses', error: err.message }); }
});

module.exports = router;
