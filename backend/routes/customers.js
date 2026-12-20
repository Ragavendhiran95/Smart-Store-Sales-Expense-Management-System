const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const Customer = require('../models/Customer');
const Sale = require('../models/Sale');
const auth = require('../middleware/auth');
const { nextCustomerCode } = require('../services/customerIdService');


// Resolve an existing customer by mobile or register a new one with a permanent ID.
router.post('/register', auth, async (req, res) => {
  try {
    const name = String(req.body.name || '').trim();
    const phone = String(req.body.phone || '').replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
    if (!name) return res.status(400).json({ message: 'Customer name is required' });
    if (!/^\d{10}$/.test(phone)) return res.status(400).json({ message: 'Enter a valid 10-digit mobile number' });

    let customer = await Customer.findOne({ ownerId: req.user.ownerId, phone });
    let created = false;
    if (!customer) {
      const customerCode = await nextCustomerCode();
      customer = new Customer({
        customerCode, name, phone,
        email: String(req.body.email || '').trim(),
        address: String(req.body.address || '').trim(),
        notes: String(req.body.notes || '').trim(),
        ownerId: req.user.ownerId
      });
      try {
        await customer.save();
        created = true;
      } catch (error) {
        // A simultaneous request may have registered the same mobile first.
        if (error.code !== 11000) throw error;
        customer = await Customer.findOne({ ownerId: req.user.ownerId, phone });
        if (!customer) throw error;
      }
    }
    res.status(created ? 201 : 200).json({ customer, created });
  } catch (err) {
    res.status(500).json({ message: 'Customer registration failed', error: err.message });
  }
});


router.get('/', auth, async (req, res) => {
  if (req.user.role !== 'owner') return res.status(403).json({ message: 'Owner access only.' });
  try {
    const [customers, purchaseCounts] = await Promise.all([
      Customer.find({ ownerId: req.user.ownerId })
        .sort({ createdAt: -1 })
        .select('customerCode name phone email address notes balanceDue totalBilled totalPaid createdAt')
        .lean(),
      Sale.aggregate([
        { $match: { ownerId: new mongoose.Types.ObjectId(req.user.ownerId), customerId: { $ne: null }, status: 'completed' } },
        { $group: { _id: '$customerId', count: { $sum: 1 } } }
      ])
    ]);
    const counts = new Map(purchaseCounts.map(item => [String(item._id), item.count]));
    res.json(customers.map(customer => ({ ...customer, purchaseCount: counts.get(String(customer._id)) || 0 })));
  } catch (err) {
    res.status(500).json({ message: 'Could not load customers', error: err.message });
  }
});

router.get('/search', auth, async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    if (!q) return res.json([]);
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const customers = await Customer.find({ ownerId: req.user.ownerId, $or: [
      { name: { $regex: escaped, $options: 'i' } },
      { phone: { $regex: escaped, $options: 'i' } },
      { customerCode: { $regex: escaped, $options: 'i' } }
    ] }).sort({ name: 1 }).limit(10);
    res.json(customers);
  } catch (err) { res.status(500).json({ message: 'Customer search failed', error: err.message }); }
});

// Update a customer's profile without changing its permanent customer code or billing aggregates.
router.put('/:id', auth, async (req, res) => {
  if (req.user.role !== 'owner') return res.status(403).json({ message: 'Owner access only.' });
  try {
    const name = String(req.body.name || '').trim();
    const phone = String(req.body.phone || '').replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!name) return res.status(400).json({ message: 'Customer name is required.' });
    if (!/^\d{10}$/.test(phone)) return res.status(400).json({ message: 'Enter a valid 10-digit mobile number.' });
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ message: 'Enter a valid email address.' });

    const duplicate = await Customer.findOne({ ownerId: req.user.ownerId, phone, _id: { $ne: req.params.id } }).select('_id customerCode');
    if (duplicate) return res.status(409).json({ message: `This mobile number already belongs to ${duplicate.customerCode || 'another customer'}.` });
    const customer = await Customer.findOneAndUpdate(
      { _id: req.params.id, ownerId: req.user.ownerId },
      { $set: { name, phone, email, address: String(req.body.address || '').trim(), notes: String(req.body.notes || '').trim() } },
      { new: true, runValidators: true }
    );
    if (!customer) return res.status(404).json({ message: 'Customer not found.' });
    res.json({ customer });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ message: 'This mobile number is already registered.' });
    res.status(500).json({ message: 'Could not update customer.', error: err.message });
  }
});

// Keep billing history intact: customers linked to bills cannot be hard-deleted.
router.delete('/:id', auth, async (req, res) => {
  if (req.user.role !== 'owner') return res.status(403).json({ message: 'Owner access only.' });
  try {
    const customer = await Customer.findOne({ _id: req.params.id, ownerId: req.user.ownerId }).select('_id customerCode name');
    if (!customer) return res.status(404).json({ message: 'Customer not found.' });
    const linkedBills = await Sale.countDocuments({ ownerId: req.user.ownerId, customerId: customer._id });
    if (linkedBills > 0) return res.status(409).json({ message: `This customer has ${linkedBills} linked bill(s). To preserve billing history and outstanding balances, this customer cannot be deleted.` });
    await Customer.deleteOne({ _id: customer._id, ownerId: req.user.ownerId });
    res.json({ message: 'Customer deleted successfully.', customerId: customer._id });
  } catch (err) {
    res.status(500).json({ message: 'Could not delete customer.', error: err.message });
  }
});

router.get('/:id/history', auth, async (req, res) => {
  if (req.user.role !== 'owner') return res.status(403).json({ message: 'Staff cannot access customer history.' });
  try {
    const customer = await Customer.findOne({ _id: req.params.id, ownerId: req.user.ownerId });
    if (!customer) return res.status(404).json({ message: 'Customer not found' });
    const sales = await Sale.find({ customerId: customer._id, ownerId: req.user.ownerId }).sort({ createdAt: -1 }).limit(100);
    res.json({ customer, sales });
  } catch (err) { res.status(500).json({ message: 'Could not load customer history', error: err.message }); }
});
module.exports = router;
