import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';

const EMPTY_FORM = { name: '', phone: '', email: '', address: '', notes: '' };
const money = value => `₹${(Number(value) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const initials = name => String(name || 'C').trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase() || '').join('');
const avatarTone = name => ['tone-lilac', 'tone-blue', 'tone-peach', 'tone-pink', 'tone-mint'][String(name || '').length % 5];

// Read the latest session token for every customer request. This avoids stale
// Axios default headers when the app session is refreshed or restored.
const customerRequestConfig = () => {
  const token = localStorage.getItem('token');
  return token ? { headers: { Authorization: `Bearer ${token}` } } : {};
};

const customerApiError = (err, fallback) => {
  if (err.response?.status === 401) return 'Your session has expired or is no longer valid. Please sign in again, then retry.';
  if (err.response?.status === 404) return 'Customer update API was not found. Restart the backend using the backend folder from this updated project, then try again.';
  return err.response?.data?.message || fallback;
};

const Customers = () => {
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [activeCustomer, setActiveCustomer] = useState(null);
  const [customerHistory, setCustomerHistory] = useState(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const pageSize = 8;

  const loadCustomers = async () => {
    try {
      const response = await axios.get('/api/customers', customerRequestConfig());
      setCustomers(Array.isArray(response.data) ? response.data : []);
    } catch (err) {
      setError(customerApiError(err, 'Unable to load customers.'));
    } finally { setLoading(false); }
  };

  useEffect(() => { loadCustomers(); }, []);
  useEffect(() => { if (notice) { const timer = setTimeout(() => setNotice(''), 3500); return () => clearTimeout(timer); } }, [notice]);

  const stats = useMemo(() => customers.reduce((acc, customer) => {
    acc.purchases += Number(customer.purchaseCount || 0);
    acc.sales += Number(customer.totalBilled || 0);
    acc.outstanding += Number(customer.balanceDue || 0);
    return acc;
  }, { purchases: 0, sales: 0, outstanding: 0 }), [customers]);

  const filteredCustomers = useMemo(() => {
    const query = search.trim().toLowerCase();
    return customers.filter(customer => {
      const matchesQuery = !query || [customer.customerCode, customer.name, customer.phone, customer.email, customer.address, customer.notes]
        .some(value => String(value || '').toLowerCase().includes(query));
      const matchesFilter = filter === 'all' || (filter === 'outstanding' ? Number(customer.balanceDue || 0) > 0 : Number(customer.balanceDue || 0) <= 0);
      return matchesQuery && matchesFilter;
    });
  }, [customers, search, filter]);

  const totalPages = Math.max(1, Math.ceil(filteredCustomers.length / pageSize));
  const visibleCustomers = filteredCustomers.slice((page - 1) * pageSize, page * pageSize);
  useEffect(() => { setPage(1); }, [search, filter]);

  const openCreate = () => { setActiveCustomer(null); setForm(EMPTY_FORM); setError(''); setModal('form'); };
  const openEdit = customer => {
    setActiveCustomer(customer);
    setForm({ name: customer.name || '', phone: customer.phone || '', email: customer.email || '', address: customer.address || '', notes: customer.notes || '' });
    setError(''); setModal('form');
  };
  const changeField = (field, value) => { setForm(current => ({ ...current, [field]: value })); setError(''); };

  const saveCustomer = async event => {
    event.preventDefault();
    const name = form.name.trim();
    const phone = form.phone.replace(/\D/g, '');
    const email = form.email.trim();
    if (!name) return setError('Customer name is required.');
    if (!/^\d{10}$/.test(phone)) return setError('Enter a valid 10-digit mobile number.');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setError('Enter a valid email address.');
    setSaving(true); setError('');
    const payload = { name, phone, email, address: form.address.trim(), notes: form.notes.trim() };
    try {
      if (activeCustomer) {
        await axios.put(`/api/customers/${activeCustomer._id}`, payload, customerRequestConfig());
        setNotice('Customer details updated successfully.');
      } else {
        const response = await axios.post('/api/customers/register', payload, customerRequestConfig());
        if (!response.data.created) {
          setError(`A customer with this mobile number already exists (${response.data.customer?.customerCode || 'existing customer'}).`);
          setSaving(false); return;
        }
        setNotice(`Customer ${response.data.customer?.customerCode || ''} added successfully.`);
      }
      setModal(null); setActiveCustomer(null); setForm(EMPTY_FORM); await loadCustomers();
    } catch (err) {
      setError(customerApiError(err, 'Could not save customer. Please try again.'));
    } finally { setSaving(false); }
  };

  const viewCustomer = async customer => {
    setActiveCustomer(customer); setCustomerHistory(null); setHistoryLoading(true); setError(''); setModal('view');
    try {
      const response = await axios.get(`/api/customers/${customer._id}/history`, customerRequestConfig());
      setCustomerHistory(response.data);
    } catch (err) { setError(customerApiError(err, 'Could not load customer details.')); }
    finally { setHistoryLoading(false); }
  };

  const deleteCustomer = async () => {
    if (!activeCustomer) return;
    setDeleting(true); setError('');
    try {
      await axios.delete(`/api/customers/${activeCustomer._id}`, customerRequestConfig());
      setModal(null); setNotice('Customer deleted successfully.'); setActiveCustomer(null); await loadCustomers();
    } catch (err) { setError(customerApiError(err, 'Could not delete customer.')); }
    finally { setDeleting(false); }
  };

  return <div className="customers-v2">
    <div className="customers-v2-hero">
      <div className="customers-v2-title">
        <div className="customers-v2-title-icon" aria-hidden="true">♟</div>
        <div><span className="customers-v2-eyebrow">CUSTOMER RELATIONSHIPS</span><h1>Customer Management</h1><p>Manage your customer profiles and information.</p></div>
      </div>
      <div className="customers-v2-hero-actions">
        <div className="customers-v2-total"><span className="customers-v2-total-icon">♟</span><strong>{customers.length}</strong><small>Total Customers</small></div>
        <button type="button" className="customers-v2-primary" onClick={openCreate}><span>＋</span> Add New Customer</button>
      </div>
    </div>

    {notice && <div className="customers-v2-toast" role="status">✓ {notice}</div>}
    {error && !modal && <div className="customers-v2-alert" role="alert">{error}<button type="button" onClick={() => setError('')} aria-label="Dismiss">×</button></div>}

    <div className="customers-v2-stats">
      <article className="customers-v2-stat stat-green"><span className="stat-icon">♟</span><div><strong>{customers.length}</strong><small>Total Customers</small></div></article>
      <article className="customers-v2-stat stat-blue"><span className="stat-icon">🛒</span><div><strong>{stats.purchases.toLocaleString('en-IN')}</strong><small>Total Purchases</small></div></article>
      <article className="customers-v2-stat stat-orange"><span className="stat-icon">₹</span><div><strong>{money(stats.sales)}</strong><small>Total Sales</small></div></article>
      <article className="customers-v2-stat stat-violet"><span className="stat-icon">◷</span><div><strong>{money(stats.outstanding)}</strong><small>Outstanding Balance</small></div></article>
    </div>

    <section className="customers-v2-list">
      <div className="customers-v2-list-head">
        <div className="customers-v2-list-title"><span className="customers-v2-list-icon">♟</span><div><h2>Customer List</h2><p>Saved customers are searchable in POS Billing.</p></div></div>
        <div className="customers-v2-tools">
          <div className="customers-v2-search"><span>⌕</span><input aria-label="Search customers" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by name, mobile or customer ID..." /></div>
          <select aria-label="Filter customers" value={filter} onChange={e => setFilter(e.target.value)}><option value="all">All Customers</option><option value="outstanding">Outstanding Balance</option><option value="clear">No Outstanding</option></select>
          <button type="button" className="customers-v2-refresh" aria-label="Refresh customers" onClick={() => { setLoading(true); loadCustomers(); }}>↻</button>
        </div>
      </div>
      {loading ? <div className="customers-v2-loading"><span className="spinner-border spinner-border-sm" /> Loading customers...</div> :
      <>
        <div className="table-responsive"><table className="customers-v2-table"><thead><tr><th>#</th><th>Customer ID</th><th>Customer Name</th><th>Mobile Number</th><th>Email</th><th>Address</th><th>Notes</th><th>Actions</th></tr></thead>
          <tbody>{visibleCustomers.map((customer, index) => <tr key={customer._id}>
            <td className="customer-v2-serial">{(page - 1) * pageSize + index + 1}</td>
            <td><span className="customer-v2-code">{customer.customerCode || '—'}</span></td>
            <td><div className="customer-v2-name"><span className={`customer-v2-avatar ${avatarTone(customer.name)}`}>{initials(customer.name)}</span><strong>{customer.name}</strong></div></td>
            <td><span className="customer-v2-contact"><b>▯</b>{customer.phone || '—'}</span></td>
            <td><span className="customer-v2-contact"><b>✉</b>{customer.email || '—'}</span></td>
            <td><span className="customer-v2-contact"><b>⌖</b><span title={customer.address || ''}>{customer.address || '—'}</span></span></td>
            <td className="customer-v2-notes" title={customer.notes || ''}>{customer.notes || '—'}</td>
            <td><div className="customer-v2-actions"><button type="button" className="action-view" onClick={() => viewCustomer(customer)}>◉ <span>View</span></button><button type="button" className="action-edit" onClick={() => openEdit(customer)}>✎ <span>Edit</span></button><button type="button" className="action-delete" onClick={() => { setActiveCustomer(customer); setError(''); setModal('delete'); }}>▤ <span>Delete</span></button></div></td>
          </tr>)}
          {!visibleCustomers.length && <tr><td colSpan="8" className="customers-v2-empty">{search || filter !== 'all' ? 'No customers match your search or filter.' : 'No customers have been added yet.'}</td></tr>}
          </tbody></table></div>
        <div className="customers-v2-pagination"><span>Showing {filteredCustomers.length ? (page - 1) * pageSize + 1 : 0} to {Math.min(page * pageSize, filteredCustomers.length)} of {filteredCustomers.length} customers</span><div><button type="button" disabled={page <= 1} onClick={() => setPage(value => value - 1)}>‹ Previous</button><strong>{page}</strong><button type="button" disabled={page >= totalPages} onClick={() => setPage(value => value + 1)}>Next ›</button></div></div>
      </>}
    </section>

    {modal === 'form' && <div className="customers-v2-overlay" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !saving) setModal(null); }}><section className="customers-v2-modal" role="dialog" aria-modal="true" aria-labelledby="customer-form-title">
      <div className="customers-v2-modal-head"><div><span className="customers-v2-modal-icon">♟</span><div><h2 id="customer-form-title">{activeCustomer ? 'Edit Customer' : 'Add New Customer'}</h2><p>{activeCustomer ? 'Update customer profile information.' : 'Create a customer profile for your store.'}</p></div></div><button type="button" onClick={() => !saving && setModal(null)} aria-label="Close">×</button></div>
      {error && <div className="customers-v2-modal-error" role="alert">{error}</div>}
      <form onSubmit={saveCustomer}><div className="customers-v2-form-grid">
        <label>Customer Name <em>*</em><input autoFocus value={form.name} onChange={e => changeField('name', e.target.value)} placeholder="Enter customer name" maxLength={100} required /></label>
        <label>Mobile Number <em>*</em><input value={form.phone} onChange={e => changeField('phone', e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="10-digit mobile number" inputMode="numeric" maxLength={10} required /><small>{form.phone.length}/10 digits</small></label>
        <label>Email Address<input type="email" value={form.email} onChange={e => changeField('email', e.target.value)} placeholder="name@example.com" maxLength={150} /></label>
        <label>Address<input value={form.address} onChange={e => changeField('address', e.target.value)} placeholder="Street, area, city" maxLength={300} /></label>
        <label className="form-notes">Notes<textarea rows="3" value={form.notes} onChange={e => changeField('notes', e.target.value)} placeholder="Add any helpful customer notes..." maxLength={1000} /></label>
      </div><div className="customers-v2-modal-actions"><button type="button" className="customers-v2-cancel" disabled={saving} onClick={() => setModal(null)}>Cancel</button><button type="submit" className="customers-v2-primary" disabled={saving}>{saving ? 'Saving...' : activeCustomer ? '✓ Save Changes' : '✓ Save Customer'}</button></div></form>
    </section></div>}

    {modal === 'view' && <div className="customers-v2-overlay" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setModal(null); }}><section className="customers-v2-modal customers-v2-detail-modal" role="dialog" aria-modal="true" aria-labelledby="customer-detail-title">
      <div className="customers-v2-modal-head"><div><span className={`customer-v2-avatar large ${avatarTone(activeCustomer?.name)}`}>{initials(activeCustomer?.name)}</span><div><h2 id="customer-detail-title">{activeCustomer?.name}</h2><p>{activeCustomer?.customerCode || 'Customer profile'}</p></div></div><button type="button" onClick={() => setModal(null)} aria-label="Close">×</button></div>
      {historyLoading ? <div className="customers-v2-loading"><span className="spinner-border spinner-border-sm" /> Loading customer history...</div> : <>
        {error && <div className="customers-v2-modal-error">{error}</div>}
        <div className="customers-v2-detail-grid"><div><small>Mobile Number</small><strong>{customerHistory?.customer?.phone || activeCustomer?.phone || '—'}</strong></div><div><small>Email</small><strong>{customerHistory?.customer?.email || activeCustomer?.email || '—'}</strong></div><div><small>Address</small><strong>{customerHistory?.customer?.address || activeCustomer?.address || '—'}</strong></div><div><small>Notes</small><strong>{customerHistory?.customer?.notes || activeCustomer?.notes || '—'}</strong></div><div><small>Total Purchases</small><strong>{(customerHistory?.sales || []).length}</strong></div><div><small>Total Sales</small><strong>{money(activeCustomer?.totalBilled)}</strong></div><div><small>Outstanding Balance</small><strong className="due-value">{money(activeCustomer?.balanceDue)}</strong></div></div>
        <div className="customers-v2-history-head"><h3>Recent Billing History</h3><span>{customerHistory?.sales?.length || 0} bills</span></div>
        <div className="customers-v2-history-table"><table><thead><tr><th>Bill No.</th><th>Date</th><th>Amount</th><th>Paid</th><th>Balance</th><th>Status</th></tr></thead><tbody>{(customerHistory?.sales || []).slice(0, 8).map(sale => <tr key={sale._id}><td>{sale.saleNumber || '—'}</td><td>{sale.createdAt ? new Date(sale.createdAt).toLocaleDateString('en-IN') : '—'}</td><td>{money(sale.totalAmount)}</td><td>{money(sale.amountPaid)}</td><td>{money(sale.balanceDue)}</td><td><span className="customer-v2-status">{sale.paymentStatus || sale.status || '—'}</span></td></tr>)}{!customerHistory?.sales?.length && <tr><td colSpan="6" className="customers-v2-empty">No billing history available.</td></tr>}</tbody></table></div>
      </>}
      <div className="customers-v2-modal-actions"><button type="button" className="customers-v2-cancel" onClick={() => setModal(null)}>Close</button><button type="button" className="customers-v2-primary" onClick={() => { const current = activeCustomer; openEdit(current); }}>✎ Edit Customer</button></div>
    </section></div>}

    {modal === 'delete' && <div className="customers-v2-overlay" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !deleting) setModal(null); }}><section className="customers-v2-modal customers-v2-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="customer-delete-title"><div className="customers-v2-confirm-icon">!</div><h2 id="customer-delete-title">Delete customer?</h2><p>Are you sure you want to delete <strong>{activeCustomer?.name}</strong> ({activeCustomer?.customerCode})? This action cannot be undone.</p>{error && <div className="customers-v2-modal-error">{error}</div>}<div className="customers-v2-modal-actions"><button type="button" className="customers-v2-cancel" disabled={deleting} onClick={() => setModal(null)}>Cancel</button><button type="button" className="customers-v2-danger" disabled={deleting} onClick={deleteCustomer}>{deleting ? 'Deleting...' : 'Delete Customer'}</button></div></section></div>}
  </div>;
};

export default Customers;
