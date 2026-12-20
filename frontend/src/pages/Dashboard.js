import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LineChart, Line } from 'recharts';

const Dashboard = () => {
  const [stats, setStats] = useState(null);
  const [chartData, setChartData] = useState([]);
  const [topProducts, setTopProducts] = useState({ rows: [], total: 0, totalPages: 0, loading: true, error: '' });
  const [lowStock, setLowStock] = useState({ rows: [], total: 0, totalPages: 0, loading: true, error: '' });
  const [topProductsPage, setTopProductsPage] = useState(1);
  const [lowStockPage, setLowStockPage] = useState(1);
  const [recentSales, setRecentSales] = useState({ rows: [], total: 0, totalPages: 0, loading: true, error: '' });
  const [recentBills, setRecentBills] = useState({ rows: [], total: 0, totalPages: 0, loading: true, error: '' });
  const [salesPage, setSalesPage] = useState(1);
  const [billsPage, setBillsPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    fetchData();
    // Keep existing dashboard aggregates fresh after billing/payment/inventory actions.
    const refreshTimer = setInterval(fetchData, 20000);
    const handleFocus = () => fetchData();
    window.addEventListener('focus', handleFocus);
    return () => { clearInterval(refreshTimer); window.removeEventListener('focus', handleFocus); };
  }, []);

  const fetchLowStock = async (page) => {
    setLowStock(current => ({ ...current, loading: true, error: '' }));
    try {
      const response = await axios.get(`/api/dashboard/low-stock?page=${page}&limit=5`);
      const totalPages = Number(response.data.totalPages || 0);
      if (page > 1 && page > totalPages) setLowStockPage(1);
      setLowStock({ rows: response.data.products || [], total: Number(response.data.total || 0), totalPages, loading: false, error: '' });
    } catch (error) {
      console.error('Low stock fetch error:', error);
      setLowStock(current => ({ ...current, loading: false, error: error.response?.data?.message || 'Could not load low-stock products.' }));
    }
  };

  const fetchTopProducts = async (page) => {
    setTopProducts(current => ({ ...current, loading: true, error: '' }));
    try {
      const response = await axios.get(`/api/dashboard/top-products?page=${page}&limit=5`);
      const totalPages = Number(response.data.totalPages || 0);
      if (page > 1 && page > totalPages) setTopProductsPage(1);
      setTopProducts({ rows: response.data.products || [], total: Number(response.data.total || 0), totalPages, loading: false, error: '' });
    } catch (error) {
      console.error('Top products fetch error:', error);
      setTopProducts(current => ({ ...current, loading: false, error: error.response?.data?.message || 'Could not load top products.' }));
    }
  };

  const fetchRecentSales = async (page) => {
    setRecentSales(current => ({ ...current, loading: true, error: '' }));
    try {
      const response = await axios.get(`/api/dashboard/recent-sales?page=${page}&limit=5`);
      setRecentSales({ rows: response.data.sales || [], total: Number(response.data.total || 0), totalPages: Number(response.data.totalPages || 0), loading: false, error: '' });
    } catch (error) {
      console.error('Recent sales fetch error:', error);
      setRecentSales(current => ({ ...current, loading: false, error: error.response?.data?.message || 'Could not load recent sales.' }));
    }
  };

  const fetchRecentBills = async (page) => {
    setRecentBills(current => ({ ...current, loading: true, error: '' }));
    try {
      const response = await axios.get(`/api/sales?page=${page}&limit=5`);
      setRecentBills({ rows: response.data.sales || [], total: Number(response.data.total || 0), totalPages: Number(response.data.totalPages || 0), loading: false, error: '' });
    } catch (error) {
      console.error('Recent bills fetch error:', error);
      setRecentBills(current => ({ ...current, loading: false, error: error.response?.data?.message || 'Could not load recent bills.' }));
    }
  };

  useEffect(() => { fetchRecentSales(salesPage); }, [salesPage]);
  useEffect(() => { fetchRecentBills(billsPage); }, [billsPage]);
  useEffect(() => {
    fetchLowStock(lowStockPage);
    fetchTopProducts(topProductsPage);
    const refreshProducts = () => { fetchLowStock(lowStockPage); fetchTopProducts(topProductsPage); };
    const refreshTimer = setInterval(refreshProducts, 20000);
    window.addEventListener('focus', refreshProducts);
    return () => { clearInterval(refreshTimer); window.removeEventListener('focus', refreshProducts); };
  }, [lowStockPage, topProductsPage]);

  const fetchData = async () => {
    try {
      const [statsRes, chartRes] = await Promise.all([
        axios.get('/api/dashboard/stats'),
        axios.get('/api/dashboard/monthly-chart')
      ]);
      setStats(statsRes.data);
      setChartData(chartRes.data);
    } catch (err) {
      console.error('Dashboard fetch error:', err);
    } finally {
      setLoading(false);
    }
  };

  if (loading) return (
    <div className="d-flex justify-content-center align-items-center" style={{ height: '60vh' }}>
      <div className="spinner-border text-primary" />
    </div>
  );

  const formatCurrency = n => `₹${(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
  const formatDateTime = value => value ? new Date(value).toLocaleString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
  const getBillPaymentLabel = bill => {
    if (bill.status === 'cancelled') return 'Cancelled';
    if (bill.status === 'returned') return 'Returned';
    if (bill.status === 'pending') return 'Pending';
    if (bill.paymentStatus === 'paid') return 'Paid';
    if (bill.paymentStatus === 'partial') return 'Partial';
    return 'Pending';
  };
  const getBillPaymentClass = bill => {
    const label = getBillPaymentLabel(bill);
    if (label === 'Paid') return 'dashboard-payment-paid';
    if (label === 'Cancelled' || label === 'Returned') return 'dashboard-payment-closed';
    return 'dashboard-payment-pending';
  };
  const renderDashboardPagination = (section, page, setPage, label) => {
    const totalPages = section.totalPages || 0;
    const start = section.total ? (page - 1) * 5 + 1 : 0;
    const end = Math.min(page * 5, section.total);
    const firstPage = Math.max(1, Math.min(page - 2, totalPages - 4));
    const lastPage = Math.min(totalPages, firstPage + 4);
    const pages = Array.from({ length: Math.max(0, lastPage - firstPage + 1) }, (_, index) => firstPage + index);
    return <div className="dashboard-recent-footer">
      <small className="text-muted">Showing {start} to {end} of {section.total} {label}</small>
      <div className="dashboard-recent-pagination">
        <button type="button" className="btn btn-sm btn-outline-primary" disabled={page <= 1 || section.loading} onClick={() => setPage(value => Math.max(1, value - 1))}>Previous</button>
        {pages.map(number => <button type="button" key={number} className={`btn btn-sm ${number === page ? 'btn-primary' : 'btn-outline-primary'}`} disabled={section.loading} onClick={() => setPage(number)}>{number}</button>)}
        <button type="button" className="btn btn-sm btn-outline-primary" disabled={page >= totalPages || section.loading} onClick={() => setPage(value => Math.min(totalPages, value + 1))}>Next</button>
      </div>
    </div>;
  };

  const renderProductPagination = (section, page, setPage, label) => {
    const totalPages = section.totalPages || 0;
    const start = section.total ? (page - 1) * 5 + 1 : 0;
    const end = Math.min(page * 5, section.total);
    const firstPage = Math.max(1, Math.min(page - 2, totalPages - 4));
    const lastPage = Math.min(totalPages, firstPage + 4);
    const pages = Array.from({ length: Math.max(0, lastPage - firstPage + 1) }, (_, index) => firstPage + index);
    return <div className="dashboard-recent-footer">
      <small className="text-muted">Showing {start} to {end} of {section.total} {label}</small>
      <div className="dashboard-recent-pagination">
        <button type="button" className="btn btn-sm btn-outline-primary" disabled={page <= 1 || section.loading} onClick={() => setPage(value => Math.max(1, value - 1))}>Previous</button>
        {pages.map(number => <button type="button" key={number} className={`btn btn-sm ${number === page ? 'btn-primary' : 'btn-outline-primary'}`} disabled={section.loading} onClick={() => setPage(number)}>{number}</button>)}
        <button type="button" className="btn btn-sm btn-outline-primary" disabled={page >= totalPages || section.loading} onClick={() => setPage(value => Math.min(totalPages, value + 1))}>Next</button>
      </div>
    </div>;
  };

  // Always render a complete rolling 12-month series, including months with no sales.
  const monthSlots = Array.from({ length: 12 }, (_, index) => {
    const date = new Date();
    date.setDate(1);
    date.setMonth(date.getMonth() - (11 - index));
    const month = date.toLocaleString('en-IN', { month: 'long' });
    const year = date.getFullYear();
    const shortMonth = date.toLocaleString('en-IN', { month: 'short' });
    const match = chartData.find(item => item.month === `${shortMonth} ${year}` || item.month === `${month} ${year}` || item.month === month);
    return { month, year, revenue: match?.revenue || 0, orders: match?.orders || 0 };
  });

  const statCards = [
    { label: "Today's Income Collected", value: formatCurrency(stats?.today?.revenue), icon: '💰', color: '#e3f2fd', iconBg: '#1976d2', sub: `${stats?.today?.orders || 0} completed bills` },
    { label: 'Monthly Income Collected', value: formatCurrency(stats?.monthly?.revenue), icon: '📅', color: '#f3e5f5', iconBg: '#7b1fa2', sub: `${stats?.monthly?.orders || 0} completed bills` },
    { label: 'Total Income Collected', value: formatCurrency(stats?.total?.revenue), icon: '📈', color: '#e8f5e9', iconBg: '#388e3c', sub: `${stats?.total?.orders || 0} completed bills` },
    { label: 'Products in Inventory', value: stats?.products?.total || 0, icon: '📦', color: '#fff3e0', iconBg: '#f57c00', sub: `${stats?.products?.lowStock || 0} low stock` },
  ];

  const financialCards = [
    { label: 'Total Expenses', value: formatCurrency(stats?.financial?.totalExpenses), valueClass: 'dashboard-financial-value--expense', icon: '▣', color: '#ffebee', iconBg: '#e53935', sub: 'Inventory purchases + operating costs' },
    { label: 'Total Income', value: formatCurrency(stats?.financial?.totalIncome), valueClass: 'dashboard-financial-value--income', icon: '↗', color: '#e8f5e9', iconBg: '#2eaa58', sub: 'Payments actually received' },
    { label: 'Pending Balance', value: formatCurrency(stats?.financial?.pendingBalance), valueClass: 'dashboard-financial-value--pending', icon: '◷', color: '#fff3e0', iconBg: '#f0a51b', sub: 'Customer amount to be received' },
    { label: 'Net Profit', value: formatCurrency(stats?.financial?.netProfit), icon: '▥', color: stats?.financial?.netProfit >= 0 ? '#e8f5e9' : '#ffebee', iconBg: stats?.financial?.netProfit >= 0 ? '#2eaa58' : '#e53935', sub: `Sales − COGS − operating expenses`, valueClass: stats?.financial?.netProfit >= 0 ? 'dashboard-financial-value--profit' : 'dashboard-financial-value--loss' },
  ];

  return (
    <div>
      <section className="dashboard-hero">
        <div className="dashboard-hero-copy">
          <span className="eyebrow">SMART STORE · LIVE OVERVIEW</span>
          <h1>Good business starts with a clear view.</h1>
          <p>Track sales, inventory and customer activity from one connected workspace.</p>
          <button className="btn btn-primary" onClick={() => navigate('/sales/new')}>＋ Create new bill</button>
        </div>
        <div className="dashboard-hero-art" aria-hidden="true">
          <div className="hero-orbit hero-orbit-one"/><div className="hero-orbit hero-orbit-two"/>
          <div className="hero-store-cube"><span className="hero-store-roof"/><span className="hero-store-awning"/><span className="hero-store-window"/><span className="hero-store-door"/><span className="hero-store-sign">SMART</span></div>
          <div className="hero-float-chip hero-chip-one">↗ &nbsp; LIVE SALES</div><div className="hero-float-chip hero-chip-two">✦ &nbsp; CLOUD POS</div>
        </div>
      </section>
      <div className="page-header d-flex justify-content-between align-items-center dashboard-section-heading">
        <div><h4>Performance overview</h4><p className="text-muted mb-0">Today’s shop performance at a glance</p></div>
      </div>

      {/* Stat Cards */}
      <div className="row g-3 mb-4">
        {statCards.map((card, i) => (
          <div key={i} className="col-12 col-md-6 col-xl-3">
            <div className="card stat-card" style={{ borderLeft: `4px solid ${card.iconBg}` }}>
              <div className="card-body d-flex justify-content-between align-items-center">
                <div>
                  <p className="text-muted mb-1 small">{card.label}</p>
                  <h4 className="mb-0 fw-bold dashboard-stat-value">{card.value}</h4>
                  <small className="text-muted">{card.sub}</small>
                </div>
                <div className="stat-icon" style={{ background: card.color, color: card.iconBg }}>
                  {card.icon}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Financial summary cards: values come from backend transaction aggregates. */}
      <div className="row g-3 mb-4">
        {financialCards.map((card, i) => (
          <div key={card.label} className="col-12 col-md-6 col-xl-3">
            <div className="card h-100" style={{ borderLeft: `4px solid ${card.iconBg}`, borderRadius: '14px', boxShadow: '0 3px 12px rgba(0,0,0,.06)' }}>
              <div className="card-body d-flex justify-content-between align-items-center">
                <div>
                  <p className="mb-1 small fw-semibold text-dark">{card.label}</p>
                  <h4 className={`mb-1 fw-bold dashboard-financial-value ${card.valueClass || ''}`}>{card.value}</h4>
                  <small className="text-muted">{card.sub}</small>
                </div>
                <div className="d-flex align-items-center justify-content-center rounded-circle" style={{ width: 52, height: 52, background: card.color, color: card.iconBg, fontSize: 25, fontWeight: 700 }}>{card.icon}</div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Alerts */}
      {stats?.products?.outOfStock > 0 && (
        <div className="alert alert-danger d-flex align-items-center" role="alert">
          ⚠️ <strong className="ms-2">{stats.products.outOfStock} product(s) are out of stock!</strong>
          <button className="btn btn-sm btn-danger ms-auto" onClick={() => navigate('/products')}>View Products</button>
        </div>
      )}
      {stats?.products?.lowStock > 0 && (
        <div className="alert alert-warning d-flex align-items-center" role="alert">
          📉 <strong className="ms-2">{stats.products.lowStock} product(s) have low stock (≤5 units).</strong>
        </div>
      )}

      {/* Charts */}
      <div className="row g-3 mb-4">
        <div className="col-12">
          <div className="card table-card">
            <div className="card-header">📊 Monthly Income Collected (Last 12 Months)</div>
            <div className="card-body">
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={monthSlots} margin={{ top: 8, right: 16, left: 8, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                  <XAxis dataKey="month" interval={0} minTickGap={0} angle={-35} textAnchor="end" height={78} tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 12 }} tickFormatter={v => `₹${(v/1000).toFixed(0)}k`} />
                  <Tooltip labelFormatter={(label, payload) => payload?.[0]?.payload ? `${label} ${payload[0].payload.year}` : label} formatter={v => [`₹${v.toLocaleString('en-IN')}`, 'Income Collected']} />
                  <Bar dataKey="revenue" fill="#1976d2" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>

      {/* Dashboard alerts and products: independent server-paginated sections. */}
      <div className="row g-3 dashboard-product-row">
        <div className="col-12 col-xl-6">
          <div className="card table-card dashboard-product-card h-100">
            <div className="card-header dashboard-recent-header">
              <strong>⚠️ Low Stock Alert</strong>
              <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => navigate('/products')}>View All</button>
            </div>
            <div className="card-body p-0">
              {lowStock.loading ? <div className="text-center text-muted p-4"><div className="spinner-border spinner-border-sm text-primary me-2" />Loading low-stock products...</div>
                : lowStock.error ? <div className="alert alert-danger m-3 mb-0">{lowStock.error}</div>
                : lowStock.rows.length === 0 ? <div className="text-center text-muted p-4">No low-stock products. All products are within their stock levels.</div>
                : <div className="table-responsive dashboard-product-table-wrap"><table className="table table-hover align-middle mb-0 dashboard-product-table">
                  <thead><tr><th>S.No</th><th>Product</th><th>Current Stock</th><th>Alert Level</th><th>Status</th></tr></thead>
                  <tbody>{lowStock.rows.map((product, index) => <tr key={product._id}>
                    <td>{(lowStockPage - 1) * 5 + index + 1}</td><td className="fw-semibold">{product.name}</td>
                    <td>{Number(product.stock || 0)} units</td><td>≤ {product.lowStockAlert ?? 5} units</td>
                    <td><span className={`dashboard-stock-badge ${Number(product.stock || 0) === 0 ? 'dashboard-stock-empty' : ''}`}>{Number(product.stock || 0) === 0 ? 'Out of Stock' : 'Low Stock'}</span></td>
                  </tr>)}</tbody>
                </table></div>}
            </div>
            {renderProductPagination(lowStock, lowStockPage, setLowStockPage, 'products')}
          </div>
        </div>
        <div className="col-12 col-xl-6">
          <div className="card table-card dashboard-product-card h-100">
            <div className="card-header dashboard-recent-header">
              <strong>🏆 Top Products</strong>
              <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => navigate('/reports')}>View All</button>
            </div>
            <div className="card-body p-0">
              {topProducts.loading ? <div className="text-center text-muted p-4"><div className="spinner-border spinner-border-sm text-primary me-2" />Loading top products...</div>
                : topProducts.error ? <div className="alert alert-danger m-3 mb-0">{topProducts.error}</div>
                : topProducts.rows.length === 0 ? <div className="text-center text-muted p-4">No completed sales records yet.</div>
                : <div className="table-responsive dashboard-product-table-wrap"><table className="table table-hover align-middle mb-0 dashboard-product-table">
                  <thead><tr><th>S.No</th><th>Product</th><th>Units Sold</th><th className="text-end">Total Sales</th></tr></thead>
                  <tbody>{topProducts.rows.map((product, index) => <tr key={String(product._id)}>
                    <td><span className="badge bg-primary">#{(topProductsPage - 1) * 5 + index + 1}</span></td>
                    <td className="fw-semibold">{product.productName || 'Unknown Product'}</td><td>{Number(product.totalQuantity || 0)} units</td>
                    <td className="text-end fw-bold text-success">{formatCurrency(product.totalRevenue)}</td>
                  </tr>)}</tbody>
                </table></div>}
            </div>
            {renderProductPagination(topProducts, topProductsPage, setTopProductsPage, 'products')}
          </div>
        </div>
      </div>

      {/* Recent transactions: two independent paginated views of the existing sales collection. */}
      <div className="row g-3 mt-1 dashboard-recent-row">
        <div className="col-12 col-xl-6">
          <div className="card table-card dashboard-recent-card h-100">
            <div className="card-header dashboard-recent-header">
              <strong>🛒 Recent Sales</strong>
              <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => navigate('/sales')}>View All</button>
            </div>
            <div className="card-body p-0">
              {recentSales.loading ? <div className="text-center text-muted p-4"><div className="spinner-border spinner-border-sm text-primary me-2" />Loading sales...</div>
                : recentSales.error ? <div className="alert alert-danger m-3 mb-0">{recentSales.error}</div>
                : recentSales.rows.length === 0 ? <div className="text-center text-muted p-4">No sales records found.</div>
                : <div className="table-responsive dashboard-recent-table-wrap"><table className="table table-hover align-middle mb-0 dashboard-recent-table">
                  <thead><tr><th>S.No</th><th>Item / Product</th><th>Qty</th><th>Amount</th><th>Date &amp; Time</th></tr></thead>
                  <tbody>{recentSales.rows.map((sale, index) => {
                    return <tr key={sale._id}><td>{(salesPage - 1) * 5 + index + 1}</td><td className="fw-semibold">{sale.productName || '—'}</td><td>{Number(sale.quantity || 0)}</td><td className="fw-semibold">{formatCurrency(sale.amount)}</td><td className="small text-nowrap">{formatDateTime(sale.createdAt)}</td></tr>;
                  })}</tbody>
                </table></div>}
            </div>
            {renderDashboardPagination(recentSales, salesPage, setSalesPage, 'sales')}
          </div>
        </div>
        <div className="col-12 col-xl-6">
          <div className="card table-card dashboard-recent-card h-100">
            <div className="card-header dashboard-recent-header">
              <strong>🧾 Recent Bills</strong>
              <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => navigate('/sales')}>View All</button>
            </div>
            <div className="card-body p-0">
              {recentBills.loading ? <div className="text-center text-muted p-4"><div className="spinner-border spinner-border-sm text-primary me-2" />Loading bills...</div>
                : recentBills.error ? <div className="alert alert-danger m-3 mb-0">{recentBills.error}</div>
                : recentBills.rows.length === 0 ? <div className="text-center text-muted p-4">No bills found.</div>
                : <div className="table-responsive dashboard-recent-table-wrap"><table className="table table-hover align-middle mb-0 dashboard-recent-table">
                  <thead><tr><th>S.No</th><th>Bill Number</th><th>Customer</th><th>Total Amount</th><th>Payment</th><th>Date &amp; Time</th></tr></thead>
                  <tbody>{recentBills.rows.map((bill, index) => <tr key={bill._id}>
                    <td>{(billsPage - 1) * 5 + index + 1}</td><td className="fw-semibold text-primary">{bill.saleNumber || '—'}</td><td>{bill.customerName || 'Walk-in Customer'}</td><td className="fw-semibold">{formatCurrency(bill.totalAmount)}</td>
                    <td><span className={`dashboard-payment-badge ${getBillPaymentClass(bill)}`}>{getBillPaymentLabel(bill)}</span></td><td className="small text-nowrap">{formatDateTime(bill.createdAt)}</td>
                  </tr>)}</tbody>
                </table></div>}
            </div>
            {renderDashboardPagination(recentBills, billsPage, setBillsPage, 'bills')}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
