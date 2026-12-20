const Customer = require('../models/Customer');
const Counter = require('../models/Counter');

// Initialize once from existing IDs so new IDs cannot collide with legacy data.
// The counter is never decremented, so deleted customer IDs are never reused.
async function nextCustomerCode() {
  const counterKey = 'customer-global';
  let counter = await Counter.findById(counterKey).lean();
  if (!counter) {
    const existing = await Customer.find({ customerCode: { $regex: /^CUS-?0*([0-9]+)$/ } })
      .select('customerCode').lean();
    const highest = existing.reduce((max, customer) => {
      const match = String(customer.customerCode || '').match(/^CUS-?0*([0-9]+)$/);
      return match ? Math.max(max, Number(match[1])) : max;
    }, 0);
    try {
      await Counter.updateOne(
        { _id: counterKey },
        { $setOnInsert: { sequence: highest } },
        { upsert: true }
      );
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
  }

  const updated = await Counter.findOneAndUpdate(
    { _id: counterKey },
    { $inc: { sequence: 1 } },
    { new: true, upsert: true }
  );
  return `CUS${String(updated.sequence).padStart(3, '0')}`;
}

module.exports = { nextCustomerCode };
