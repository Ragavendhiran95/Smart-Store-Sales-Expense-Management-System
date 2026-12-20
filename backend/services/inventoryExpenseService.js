const Expense = require('../models/Expense');

/**
 * Create the one-time opening-stock expense for a product.
 * The deterministic sourceKey plus the unique (ownerId, sourceKey) index makes
 * this safe to retry from both product creation and dashboard reconciliation.
 */
async function ensureOpeningStockExpense(product, ownerId) {
  const quantity = Number(product.stock || 0);
  const unitCost = Number(product.purchasePrice || 0);
  if (!product?._id || !ownerId || quantity <= 0 || unitCost <= 0) return null;

  const sourceKey = `product:${product._id}:opening-stock`;
  const expense = await Expense.findOneAndUpdate(
    { ownerId, sourceKey },
    {
      $setOnInsert: {
        type: 'product_purchase',
        category: 'Inventory Purchase',
        description: `Opening stock purchase: ${product.name}`,
        productId: product._id,
        productName: product.name,
        quantity,
        unitCost,
        amount: Number((quantity * unitCost).toFixed(2)),
        sourceKey,
        expenseDate: product.createdAt || new Date(),
        ownerId
      }
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  return expense;
}

/**
 * Repair opening-stock records for products created before expense tracking,
 * or where a previous request saved the product but failed before saving its
 * expense. Never overwrites an existing purchase transaction.
 */
async function reconcileOpeningStockExpenses(ownerId) {
  const Product = require('../models/Product');
  const products = await Product.find({
    ownerId,
    stock: { $gt: 0 },
    purchasePrice: { $gt: 0 }
  }).select('_id name stock purchasePrice createdAt').lean();

  let createdOrFound = 0;
  for (const product of products) {
    const existingPurchase = await Expense.findOne({
      ownerId,
      sourceKey: `product:${product._id}:opening-stock`
    }).select('_id').lean();
    if (existingPurchase) continue;
    await ensureOpeningStockExpense(product, ownerId);
    createdOrFound += 1;
  }
  return { checked: products.length, reconciled: createdOrFound };
}

module.exports = { ensureOpeningStockExpense, reconcileOpeningStockExpenses };
