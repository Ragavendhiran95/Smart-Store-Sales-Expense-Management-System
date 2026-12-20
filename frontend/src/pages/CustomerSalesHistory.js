import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { useNavigate, useParams } from 'react-router-dom';

const money = value => `₹${(Number(value) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dateOnly = value => value ? new Date(value).toLocaleDateString('en-IN') : '—';
const timeOnly = value => value ? new Date(value).toLocaleTimeString('en-IN') : '—';

const CustomerSalesHistory = () => {
  const { customerId } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedBill, setSelectedBill] = useState(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      setLoading(true); setError('');
      try {
        const response = await axios.get(`/api/sales/customers/${customerId}/history`);
        if (mounted) setData(response.data);
      } catch (err) {
        if (mounted) setError(err.response?.data?.message || 'Could not load customer history.');
      } finally { if (mounted) setLoading(false); }
    })();
    return () => { mounted = false; };
  }, [customerId]);

  const shareBill = async (bill) => {
    const itemLines = (bill.items || []).map((item, index) =>
      `${index + 1}. ${item.productName || 'Product'} — ${item.quantity || 0} x ${money(item.unitPrice)} = ${money(item.subtotal)}`
    );
    const message = [
      `SMART STORE — INVOICE`,
      `Bill No: ${bill.saleNumber || '—'}`,
      `Date: ${new Date(bill.createdAt).toLocaleString('en-IN')}`,
      `Customer: ${customerNameForShare(bill, data?.customer)}`,
      `Customer ID: ${data?.customer?.customerCode || '—'}`,
      '', 'ITEMS', ...(itemLines.length ? itemLines : ['No item details available']),
      '',
      `Previous Outstanding: ${money(bill.previousBalance)}`,
      `Bill Total: ${money(bill.totalAmount)}`,
      `Amount Paid: ${money(bill.amountPaid)}`,
      `Balance Due: ${money(bill.balanceDue)}`,
      `Payment Method: ${String(bill.paymentMethod || '—').replace('_', ' ').toUpperCase()}`,
      `Payment Status: ${bill.paymentStatus || bill.status || '—'}`,
      '', 'Thank you for your business!'
    ].join('\n');

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: `Invoice ${bill.saleNumber || ''}`, text: message });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
  };

  const customerNameForShare = (bill, currentCustomer) => bill.customerName || currentCustomer?.name || 'Customer';

  if (loading) return <div className="text-center p-5"><div className="spinner-border text-primary" /></div>;
  if (error) return <div><button className="btn btn-outline-secondary mb-3" onClick={() => navigate('/sales')}>← Back to Sales History</button><div className="alert alert-danger">{error}</div></div>;
  if (!data) return null;
  const { customer, summary, bills } = data;

  return <div className="customer-history-page">
    <div className="page-header d-flex justify-content-between align-items-center flex-wrap gap-2">
      <div><h4>Customer Sales History</h4><p className="text-muted mb-0">Complete bills and payment records</p></div>
      <button className="btn btn-outline-secondary" onClick={() => navigate('/sales')}>← Back to Sales History</button>
    </div>

    <section className="card table-card mb-4">
      <div className="card-header"><strong>Customer Information</strong></div>
      <div className="card-body"><div className="row g-3">
        <div className="col-12 col-md-3"><small className="text-muted d-block">Customer ID</small><strong className="text-primary">{customer.customerCode || '—'}</strong></div>
        <div className="col-12 col-md-3"><small className="text-muted d-block">Customer Name</small><strong>{customer.name}</strong></div>
        <div className="col-12 col-md-3"><small className="text-muted d-block">Mobile Number</small><strong>{customer.phone || '—'}</strong></div>
        <div className="col-12 col-md-3"><small className="text-muted d-block">Email</small><strong>{customer.email || '—'}</strong></div>
        {customer.address && <div className="col-12"><small className="text-muted d-block">Address</small>{customer.address}</div>}
      </div></div>
    </section>

    <div className="row g-3 mb-4">
      <div className="col-6 col-xl-3"><div className="card customer-metric"><small>Total Number of Bills</small><strong>{summary.totalBills}</strong></div></div>
      <div className="col-6 col-xl-3"><div className="card customer-metric"><small>Total Purchase Amount</small><strong>{money(summary.totalPurchaseAmount)}</strong></div></div>
      <div className="col-6 col-xl-3"><div className="card customer-metric metric-paid"><small>Total Amount Paid</small><strong>{money(summary.totalPaidAmount)}</strong></div></div>
      <div className="col-6 col-xl-3"><div className="card customer-metric metric-due"><small>Total Outstanding Balance</small><strong>{money(summary.totalOutstandingBalance)}</strong></div></div>
      <div className="col-6 col-xl-3"><div className="card customer-metric"><small>Cash Paid</small><strong>{money(summary.cashPaid)}</strong></div></div>
      <div className="col-6 col-xl-3"><div className="card customer-metric"><small>UPI Paid</small><strong>{money(summary.upiPaid)}</strong></div></div>
      <div className="col-6 col-xl-3"><div className="card customer-metric"><small>Card Paid</small><strong>{money(summary.cardPaid)}</strong></div></div>
    </div>

    <section className="card table-card">
      <div className="card-header"><strong>Individual Bill History</strong><span className="text-muted small ms-2">{bills.length} records · latest first</span></div>
      <div className="card-body p-0">
        {!bills.length ? <div className="text-center text-muted p-5">No bills found for this customer.</div> :
        <div className="table-responsive"><table className="table table-hover align-middle mb-0 customer-bill-table">
          <thead className="table-light"><tr><th>Bill Number</th><th>Bill Date</th><th>Bill Time</th><th>Total Amount</th><th>Previous Outstanding</th><th>Amount Paid</th><th>Remaining Balance</th><th>Payment Method</th><th>Payment Status</th><th>View Bill</th><th>Share</th></tr></thead>
          <tbody>{bills.map(bill => <tr key={bill._id}>
            <td className="fw-semibold text-primary">{bill.saleNumber}</td><td>{dateOnly(bill.createdAt)}</td><td>{timeOnly(bill.createdAt)}</td>
            <td className="fw-semibold">{money(bill.totalAmount)}</td><td>{money(bill.previousBalance)}</td>
            <td className="text-success">{money(bill.amountPaid)}</td><td className={Number(bill.balanceDue) > 0 ? 'text-danger fw-semibold' : 'text-success'}>{money(bill.balanceDue)}</td>
            <td>{String(bill.paymentMethod || '—').replace('_', ' ').toUpperCase()}</td>
            <td><span className={`badge ${bill.status !== 'completed' ? 'bg-secondary' : bill.paymentStatus === 'paid' ? 'bg-success' : 'bg-warning text-dark'}`}>{bill.status === 'completed' ? bill.paymentStatus : bill.status}</span></td>
            <td><button className="btn btn-sm btn-outline-primary" onClick={() => setSelectedBill(bill)}>View Bill</button></td>
            <td><button className="btn btn-sm btn-success" onClick={() => shareBill(bill)} aria-label={`Share invoice ${bill.saleNumber}`}>Share</button></td>
          </tr>)}</tbody>
        </table></div>}
      </div>
    </section>

    {bills.some(b => (b.payments || []).length) && <section className="card table-card mt-4">
      <div className="card-header"><strong>Payment History</strong></div>
      <div className="card-body p-0"><div className="table-responsive"><table className="table table-sm table-hover mb-0">
        <thead className="table-light"><tr><th>Bill Number</th><th>Payment Date</th><th>Method</th><th>Amount</th><th>Received By</th><th>Reference / Notes</th></tr></thead>
        <tbody>{bills.flatMap(b => (b.payments || []).map((payment, i) => ({ ...payment, saleNumber: b.saleNumber, key: `${b._id}-${i}` }))).sort((a,b) => new Date(b.paidAt)-new Date(a.paidAt)).map(payment => <tr key={payment.key}><td>{payment.saleNumber}</td><td>{new Date(payment.paidAt).toLocaleString('en-IN')}</td><td>{String(payment.method || 'cash').replace('_',' ').toUpperCase()}</td><td className="text-success fw-semibold">{money(payment.amount)}</td><td>{payment.receivedByName || 'Legacy / Bill creator'}</td><td>{payment.notes || '—'}</td></tr>)}</tbody>
      </table></div></div>
    </section>}

    {selectedBill && <div className="modal show d-block" role="dialog" style={{ background: 'rgba(10,20,50,.55)' }} onClick={() => setSelectedBill(null)}>
      <div className="modal-dialog modal-lg modal-dialog-centered" onClick={e => e.stopPropagation()}><div className="modal-content">
        <div className="modal-header"><h5 className="modal-title">Bill Details — {selectedBill.saleNumber}</h5><button className="btn-close" onClick={() => setSelectedBill(null)} /></div>
        <div className="modal-body">
          <div className="row mb-3"><div className="col-md-6"><p><b>Customer:</b> {customer.name}</p><p><b>Customer ID:</b> {customer.customerCode}</p></div><div className="col-md-6"><p><b>Date:</b> {new Date(selectedBill.createdAt).toLocaleString('en-IN')}</p><p><b>Status:</b> {selectedBill.status}</p></div></div>
          <div className="table-responsive"><table className="table table-sm"><thead><tr><th>Product</th><th>Qty</th><th>Unit Price</th><th>Subtotal</th></tr></thead><tbody>{(selectedBill.items || []).map((item,i) => <tr key={i}><td>{item.productName}</td><td>{item.quantity}</td><td>{money(item.unitPrice)}</td><td>{money(item.subtotal)}</td></tr>)}</tbody></table></div>
          <div className="text-end"><div>Previous Outstanding: {money(selectedBill.previousBalance)}</div><div>Bill Total: {money(selectedBill.totalAmount)}</div><div>Amount Paid: {money(selectedBill.amountPaid)}</div><strong>Remaining Balance: {money(selectedBill.balanceDue)}</strong></div>
        </div>
        <div className="modal-footer"><button className="btn btn-success" onClick={() => shareBill(selectedBill)}>Share Bill</button><button className="btn btn-secondary" onClick={() => setSelectedBill(null)}>Close</button></div>
      </div></div>
    </div>}
  </div>;
};

export default CustomerSalesHistory;
