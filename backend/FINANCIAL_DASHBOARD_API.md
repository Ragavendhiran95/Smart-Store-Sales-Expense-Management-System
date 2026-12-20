# Financial dashboard integration

The dashboard's `GET /api/dashboard/stats` response now includes a `financial` object:

- `totalExpenses`: product opening-stock purchases + additional stock purchases + operating expenses.
- `totalIncome`: total amount on completed bills only (cancelled and returned bills are excluded).
- `pendingBalance`: aggregate customer balances plus outstanding walk-in bills. Customer-level balances are used for named customers so previous balances are not double-counted across invoices.
- `costOfGoodsSold`: sold quantity multiplied by the unit purchase cost captured on each sale item.
- `operatingExpenses`: manually recorded operating costs.
- `netProfit`: `totalIncome - costOfGoodsSold - operatingExpenses`.

## Operating expenses

`POST /api/expenses` (owner only):

```json
{
  "sourceKey": "expense-unique-id-from-client",
  "category": "Rent",
  "description": "Shop rent",
  "amount": 12000,
  "expenseDate": "2026-12-19",
  "notes": "December"
}
```

`sourceKey` is required and unique per store; repeat submissions with the same key return the existing expense. `GET /api/expenses` lists recent entries.

## Later customer payments

`POST /api/sales/:saleId/payments` (authenticated):

```json
{
  "paymentId": "unique-payment-id-from-client",
  "amount": 500,
  "method": "cash",
  "notes": "Part payment"
}
```

The payment is appended to the bill's `payments` history, the bill and customer balances are reduced, and duplicate `paymentId` submissions are ignored. Existing `GET /api/customers/:id/history` returns the related bills and their payment histories.

## Returns

`PUT /api/sales/:saleId/return` (owner only) processes a full-bill return once, restores stock, marks the sale `returned`, and excludes it from income and profit. `PUT /api/sales/:saleId/cancel` continues to handle cancellation.

## Purchase expense automation

Creating a product with opening stock creates one opening-stock purchase expense. Increasing stock through the product update API records only the positive stock delta at the product's current purchase price. Editing other product details, or lowering stock, does not create a purchase expense.

## Historical data note

Transactions created before this integration do not contain a reliable purchase ledger or per-sale cost snapshot. For older sales, COGS falls back to the product's current `purchasePrice` when the sale item has no stored cost. Old product purchases are not fabricated or backfilled because the original purchase date/quantity/cost cannot be reliably inferred. New transactions are recorded with purchase and sale cost snapshots.

## Opening stock expense reconciliation

When a product is created with a positive opening stock and purchase price, the backend upserts one `product_purchase` expense using the stable key `product:<productId>:opening-stock`. The dashboard stats endpoint also reconciles existing products that have positive stock and purchase price but no product-purchase expense. This repairs interrupted/older product saves without creating duplicate records. Product edits that do not increase stock do not create expenses.
