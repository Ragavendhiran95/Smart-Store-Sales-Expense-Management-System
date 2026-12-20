import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';

const money = value => `₹${(Number(value) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dateTime = value => value ? new Date(value).toLocaleString('en-IN') : '—';

const Sales = () => {
  const [customers, setCustomers] = useState([]);
  const [todaySummary, setTodaySummary] = useState({ cash: 0, upi: 0, pending: 0, totalCollected: 0, date: '' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({ startDate: '', endDate: '', status: '' });
  const navigate = useNavigate();
  const totals = customers.reduce((sum, customer) => ({
    purchase: sum.purchase + Number(customer.totalSalesAmount || 0),
    paid: sum.paid + Number(customer.totalPaidAmount || 0),
    outstanding: sum.outstanding + Number(customer.outstandingBalance || 0),
    cash: sum.cash + Number(customer.cashPaid || 0),
    upi: sum.upi + Number(customer.upiPaid || 0)
  }), { purchase: 0, paid: 0, outstanding: 0, cash: 0, upi: 0 });

  const fetchCustomers = async () => {
    setLoading(true);
    setError('');
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => value && params.set(key, value));

    try {
      // Preferred endpoint: server-side grouping by permanent customer ID.
      const [response, todayResponse] = await Promise.all([
        axios.get(`/api/sales/customers/summary?${params.toString()}`),
        axios.get('/api/sales/today/collection-summary')
      ]);
      setCustomers(response.data.customers || []);
      setTodaySummary(todayResponse.data || { cash: 0, upi: 0, pending: 0, totalCollected: 0 });
    } catch (summaryError) {
      // Compatibility path for installations where the new summary route has
      // not yet been deployed/restarted. Reuse existing sales + customer APIs.
      try {
        const [salesResponse, customersResponse] = await Promise.all([
          axios.get(`/api/sales?${new URLSearchParams({ ...Object.fromEntries(params), page: '1', limit: '1000' }).toString()}`),
          axios.get('/api/customers')
        ]);

        const sales = salesResponse.data.sales || [];
        const customerRows = Array.isArray(customersResponse.data) ? customersResponse.data : [];
        const customerMap = new Map(customerRows.map(c => [String(c._id), c]));
        const groups = new Map();

        sales.forEach(sale => {
          const phone = String(sale.customerPhone || '').replace(/\D/g, '');
          const legacyName = String(sale.customerName || 'Walk-in Customer').trim().toLowerCase();
          const key = sale.customerId
            ? String(sale.customerId)
            : `legacy:${phone || legacyName}`;
          if (!groups.has(key)) {
            const profile = sale.customerId ? customerMap.get(String(sale.customerId)) : null;
            groups.set(key, {
              customerId: sale.customerId || null,
              customerCode: profile?.customerCode || sale.customerCode || '',
              customerName: profile?.name || sale.customerName || 'Walk-in Customer',
              mobileNumber: profile?.phone || sale.customerPhone || '',
              totalBills: 0,
              totalSalesAmount: 0,
              totalPaidAmount: 0,
              outstandingBalance: Number(profile?.balanceDue || 0),
              latestBillAt: sale.createdAt
            });
          }
          const group = groups.get(key);
          group.totalBills += 1;
          if (sale.status === 'completed') {
            group.totalSalesAmount += Number(sale.totalAmount || 0);
            group.totalPaidAmount += Number(sale.amountPaid || 0);
            if (!sale.customerId) group.outstandingBalance += Number(sale.balanceDue || 0);
          }
          if (new Date(sale.createdAt) > new Date(group.latestBillAt)) {
            group.latestBillAt = sale.createdAt;
          }
        });

        const result = [...groups.values()]
          .filter(group => !filters.status || sales.some(sale => {
            const phone = String(sale.customerPhone || '').replace(/\D/g, '');
            const legacyName = String(sale.customerName || 'Walk-in Customer').trim().toLowerCase();
            const key = sale.customerId ? String(sale.customerId) : `legacy:${phone || legacyName}`;
            return key === (group.customerId ? String(group.customerId) : `legacy:${String(group.mobileNumber || '').replace(/\D/g, '') || String(group.customerName || '').trim().toLowerCase()}`)
              && sale.status === filters.status;
          }))
          .sort((a, b) => new Date(b.latestBillAt) - new Date(a.latestBillAt));
        setCustomers(result);
      } catch (fallbackError) {
        setError(
          fallbackError.response?.data?.message ||
          summaryError.response?.data?.message ||
          'Could not load customer sales history. Check that the backend server is running and restart it after updating the project.'
        );
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchCustomers(); }, [filters.startDate, filters.endDate, filters.status]);

  return (
    <div className="customer-sales-page">
      <div className="page-header d-flex justify-content-between align-items-center flex-wrap gap-2">
        <div><h4>Customer-Wise Sales History</h4><p className="text-muted mb-0">{customers.length} customers · purchase and payment summary</p></div>
        <button className="btn btn-primary" onClick={() => navigate('/sales/new')}>+ Create Bill</button>
      </div>

      <section className="mb-4" aria-label="Today sales collection summary">
        <div className="d-flex align-items-center justify-content-between flex-wrap gap-2 mb-2">
          <h6 className="mb-0 fw-bold">Today’s Sales &amp; Collection</h6>
          <span className="text-muted small">{todaySummary.date || new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium' }).format(new Date())} · {todaySummary.bills || 0} bills</span>
        </div>
        <div className="row g-3">
          <div className="col-6 col-xl-3"><div className="card customer-metric h-100"><small>Today Cash Collection</small><strong className="text-success">{money(todaySummary.cash)}</strong></div></div>
          <div className="col-6 col-xl-3"><div className="card customer-metric h-100"><small>Today UPI Collection</small><strong className="text-primary">{money(todaySummary.upi)}</strong></div></div>
          <div className="col-6 col-xl-3"><div className="card customer-metric h-100"><small>Today Total Collected</small><strong>{money(todaySummary.totalCollected)}</strong></div></div>
          <div className="col-6 col-xl-3"><div className="card customer-metric metric-due h-100"><small>Today Pending Balance</small><strong className="text-danger">{money(todaySummary.pending)}</strong></div></div>
        </div>
      </section>

      <div className="card table-card mb-4 customer-sales-filter">
        <div className="card-body">
          <div className="row g-3 align-items-end">
            <div className="col-6 col-md-3"><label className="form-label small">From Date</label><input type="date" className="form-control" value={filters.startDate} onChange={e => setFilters(v => ({ ...v, startDate: e.target.value }))} /></div>
            <div className="col-6 col-md-3"><label className="form-label small">To Date</label><input type="date" className="form-control" value={filters.endDate} onChange={e => setFilters(v => ({ ...v, endDate: e.target.value }))} /></div>
            <div className="col-6 col-md-3"><label className="form-label small">Bill Status</label><select className="form-select" value={filters.status} onChange={e => setFilters(v => ({ ...v, status: e.target.value }))}><option value="">All statuses</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option><option value="returned">Returned</option><option value="pending">Pending</option></select></div>
            <div className="col-6 col-md-3"><button className="btn btn-outline-secondary w-100" onClick={() => setFilters({ startDate: '', endDate: '', status: '' })}>Clear Filters</button></div>
          </div>
        </div>
      </div>

      <div className="card table-card">
        <div className="card-header d-flex align-items-center justify-content-between"><strong>Customer Sales Summary</strong><span className="badge bg-primary">{customers.length} customers</span></div>
        <div className="card-body p-0">
          {loading ? <div className="text-center p-5"><div className="spinner-border text-primary" /></div>
            : error ? <div className="alert alert-danger m-3">{error}</div>
            : customers.length === 0 ? <div className="text-center text-muted p-5">No customer sales records found.</div>
            : <div className="table-responsive"><table className="table table-hover align-middle mb-0 customer-sales-table">
              <thead className="table-light"><tr><th>Customer ID</th><th>Customer</th><th>Mobile Number</th><th>Total Bills</th><th>Total Sales Amount</th><th>Total Paid Amount</th><th>Cash Paid</th><th>UPI Paid</th><th>Outstanding Balance</th><th>Last Payment</th><th>Action</th></tr></thead>
              <tbody>{customers.map((customer, index) => <tr key={customer.customerId || `${customer.customerName}-${customer.mobileNumber}-${index}`}>
                <td><span className="fw-semibold text-primary">{customer.customerCode || 'Legacy'}</span></td>
                <td className="fw-semibold">{customer.customerName}</td><td>{customer.mobileNumber || '—'}</td>
                <td><span className="badge bg-light text-dark">{customer.totalBills}</span></td>
                <td className="fw-bold">{money(customer.totalSalesAmount)}</td>
                <td className="text-success fw-semibold">{money(customer.totalPaidAmount)}</td>
                <td className="text-success">{money(customer.cashPaid)}</td>
                <td className="text-primary">{money(customer.upiPaid)}</td>
                <td className={Number(customer.outstandingBalance) > 0 ? 'text-danger fw-bold' : 'text-success fw-semibold'}>{money(customer.outstandingBalance)}</td>
                <td className="small">{customer.latestPaymentAt ? dateTime(customer.latestPaymentAt) : '—'}</td>
                <td>{customer.customerId ? <button className="btn btn-sm btn-outline-primary" onClick={() => navigate(`/sales/customer/${customer.customerId}`)}>View Details</button> : <span className="text-muted small">No customer profile</span>}</td>
              </tr>)}</tbody>
            </table></div>}
        </div>
      </div>
    </div>
  );
};

export default Sales;
