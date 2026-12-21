import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';

const statusLabel = (status) => ({ pending: 'Pending', approved: 'Approved', rejected: 'Rejected' }[status] || 'Approved');

function PresenceStatus({ isOnline }) {
  return <span
    title={isOnline ? 'Recent heartbeat received' : 'No heartbeat received in the last 2 minutes'}
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: 7,
      whiteSpace: 'nowrap',
      fontSize: '0.875rem',
      fontWeight: 600,
      color: isOnline ? '#16834a' : '#dc2626'
    }}
  >
    <span aria-hidden="true" style={{
      width: 9,
      height: 9,
      borderRadius: '50%',
      display: 'inline-block',
      backgroundColor: isOnline ? '#16a34a' : '#dc2626'
    }} />
    {isOnline ? 'Live' : 'Inactive'}
  </span>;
}

export default function AdminDashboard() {
  const [overview, setOverview] = useState({ totalStores: 0, pendingStores: 0, approvedStores: 0, rejectedStores: 0, totalStaff: 0 });
  const [stores, setStores] = useState([]);
  const [filter, setFilter] = useState('pending');
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [historyStore, setHistoryStore] = useState(null);
  const [historyRows, setHistoryRows] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');

  const loadData = useCallback(async (options = {}) => {
    const silent = options && options.silent === true;
    if (!silent) setLoading(true);
    setError('');
    try {
      const [summary, list] = await Promise.all([
        axios.get('/api/admin/overview'),
        axios.get('/api/admin/stores', { params: filter === 'all' ? {} : { status: filter } })
      ]);
      setOverview(summary.data); setStores(list.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load admin data. Please sign in again.');
    } finally { if (!silent) setLoading(false); }
  }, [filter]);

  useEffect(() => {
    loadData();
    const presenceRefresh = setInterval(() => {
      loadData({ silent: true });
    }, 30000);
    return () => clearInterval(presenceRefresh);
  }, [loadData]);

  const updateApproval = async (store, status) => {
    const note = status === 'rejected' ? window.prompt('Enter the reason for rejecting this store request:') : '';
    if (status === 'rejected' && !String(note || '').trim()) return;
    if (status === 'approved' && !window.confirm(`Approve ${store.storeName}?`)) return;
    setActionId(String(store._id)); setError(''); setNotice('');
    try {
      const result = await axios.patch(`/api/admin/stores/${store._id}/approval`, { status, note });
      setNotice(result.data.message); await loadData();
    } catch (err) { setError(err.response?.data?.message || 'Could not update this request.'); }
    finally { setActionId(''); }
  };

  const toggleStore = async (store) => {
    const next = !store.isActive;
    if (!window.confirm(`${next ? 'Activate' : 'Suspend'} ${store.storeName}?`)) return;
    setActionId(String(store._id)); setError(''); setNotice('');
    try {
      const result = await axios.patch(`/api/admin/stores/${store._id}/active`, { isActive: next });
      setNotice(result.data.message); await loadData();
    } catch (err) { setError(err.response?.data?.message || 'Could not update store status.'); }
    finally { setActionId(''); }
  };

  const openHistory = async (store) => {
    setHistoryStore(store);
    setHistoryRows([]);
    setHistoryError('');
    setHistoryLoading(true);
    try {
      const response = await axios.get(`/api/admin/stores/${store._id}/history`);
      setHistoryRows(response.data.sessions || []);
    } catch (err) {
      setHistoryError(err.response?.data?.message || 'Unable to load login history.');
    } finally {
      setHistoryLoading(false);
    }
  };

  const formatDateTime = (value) => value ? new Date(value).toLocaleString() : '—';
  const formatDuration = (seconds = 0) => {
    const total = Math.max(0, Number(seconds) || 0);
    const days = Math.floor(total / 86400);
    const hours = Math.floor((total % 86400) / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    return [days ? `${days}d` : '', hours ? `${hours}h` : '', minutes ? `${minutes}m` : '', `${secs}s`].filter(Boolean).join(' ');
  };

  const stats = [
    ['Total Stores', overview.totalStores, 'all'],
    ['Pending Requests', overview.pendingStores, 'pending'],
    ['Approved Stores', overview.approvedStores, 'approved'],
    ['Rejected Stores', overview.rejectedStores, 'rejected']
  ];

  return <div className="admin-dashboard container-fluid py-3 py-md-4">
    <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
      <div><div className="admin-eyebrow">PLATFORM CONTROL</div><h1 className="h3 fw-bold mb-1">Super Admin Dashboard</h1><p className="text-muted mb-0">Review store registrations and manage platform access.</p></div>
      <button className="btn btn-outline-primary" onClick={loadData} disabled={loading}>↻ Refresh</button>
    </div>

    {error && <div className="alert alert-danger" role="alert">{error}</div>}
    {notice && <div className="alert alert-success" role="status">{notice}</div>}

    <div className="row g-3 mb-4">
      {stats.map(([label, value, key]) => <div className="col-6 col-xl-3" key={label}>
        <button type="button" className={`admin-stat-card w-100 text-start ${filter === key ? 'selected' : ''}`} onClick={() => setFilter(key)}>
          <span>{label}</span><strong>{value}</strong><small>View {key === 'all' ? 'all stores' : `${key} stores`}</small>
        </button>
      </div>)}
    </div>

    <section className="admin-panel">
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <div><h2 className="h5 fw-bold mb-1">Store Management</h2><p className="text-muted small mb-0">New registrations remain locked until approved.</p></div>
        <select className="form-select" style={{ maxWidth: 190 }} value={filter} onChange={e => setFilter(e.target.value)} aria-label="Filter stores">
          <option value="pending">Pending requests</option><option value="approved">Approved stores</option><option value="rejected">Rejected stores</option><option value="all">All stores</option>
        </select>
      </div>
      {loading ? <div className="text-center py-5"><span className="spinner-border text-primary" /></div> : stores.length === 0 ? <div className="admin-empty">No {filter === 'all' ? '' : filter} store records found.</div> :
        <div className="table-responsive"><table className="table align-middle admin-store-table mb-0">
          <thead><tr><th>Store / Owner</th><th>Contact</th><th>Location</th><th>Registered</th><th>Approval</th><th>Access</th><th className="text-end">Actions</th></tr></thead>
          <tbody>{stores.map(store => <tr key={store._id}>
            <td><strong>{store.storeName}</strong><small>{store.name}</small></td>
            <td>{store.email}<small>{store.mobileNumber || '—'}</small></td>
            <td>{[store.city, store.state].filter(Boolean).join(', ') || '—'}<small>{store.pincode || ''}</small></td>
            <td>{store.createdAt ? new Date(store.createdAt).toLocaleDateString() : '—'}</td>
            <td><span className={`admin-status ${store.approvalStatus || 'approved'}`}>{statusLabel(store.approvalStatus || 'approved')}</span></td>
            <td>{store.isActive === false
              ? <span className="text-danger small fw-semibold">Suspended</span>
              : <PresenceStatus isOnline={store.isOnline === true} />}</td>
            <td className="text-end"><div className="d-flex justify-content-end flex-wrap gap-1">
              <button className="btn btn-sm btn-outline-primary" onClick={() => openHistory(store)}>View History</button>
              {(store.approvalStatus || 'approved') === 'pending' && <><button className="btn btn-sm btn-success" disabled={!!actionId} onClick={() => updateApproval(store, 'approved')}>{actionId === String(store._id) ? 'Saving…' : 'Approve'}</button><button className="btn btn-sm btn-outline-danger" disabled={!!actionId} onClick={() => updateApproval(store, 'rejected')}>Reject</button></>}
              {(store.approvalStatus || 'approved') === 'approved' && <button className={`btn btn-sm ${store.isActive === false ? 'btn-success' : 'btn-outline-danger'}`} disabled={!!actionId} onClick={() => toggleStore(store)}>{store.isActive === false ? 'Activate' : 'Suspend'}</button>}
              {(store.approvalStatus || 'approved') === 'rejected' && <button className="btn btn-sm btn-outline-primary" disabled={!!actionId} onClick={() => updateApproval(store, 'approved')}>Approve</button>}
            </div></td>
          </tr>)}</tbody>
        </table></div>}
    </section>
    {historyStore && <div role="dialog" aria-modal="true" aria-labelledby="login-history-title" onClick={(event) => { if (event.target === event.currentTarget) setHistoryStore(null); }}
      style={{ position: 'fixed', inset: 0, zIndex: 1050, background: 'rgba(15, 23, 42, .55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <section className="bg-white rounded-4 shadow-lg w-100" style={{ maxWidth: 1100, maxHeight: '85vh', overflow: 'auto', padding: 22 }}>
        <div className="d-flex justify-content-between align-items-center gap-3 mb-3">
          <div><h2 id="login-history-title" className="h5 fw-bold mb-1">Login History</h2><p className="text-muted small mb-0">{historyStore.storeName} — owner and staff sessions</p></div>
          <button className="btn btn-outline-secondary btn-sm" onClick={() => setHistoryStore(null)}>Close ✕</button>
        </div>
        {historyError && <div className="alert alert-danger">{historyError}</div>}
        {historyLoading ? <div className="text-center py-4"><span className="spinner-border text-primary" /></div> :
          <div className="table-responsive"><table className="table table-sm table-hover align-middle">
            <thead><tr><th>User</th><th>Role</th><th>Login time</th><th>Logout / Last seen</th><th>Duration</th><th>Status</th></tr></thead>
            <tbody>{historyRows.length === 0 ? <tr><td colSpan="6" className="text-center text-muted py-4">No login history recorded yet. New logins will appear here.</td></tr> :
              historyRows.map(row => <tr key={row._id}>
                <td><strong>{row.userName || 'Unknown user'}</strong><small>{row.userEmail || ''}{row.staffId ? ` · ${row.staffId}` : ''}</small></td>
                <td className="text-capitalize">{row.userRole}</td>
                <td>{formatDateTime(row.loginAt)}</td>
                <td>{row.logoutAt ? formatDateTime(row.logoutAt) : row.status === 'active' ? 'Still logged in' : formatDateTime(row.lastSeenAt)}</td>
                <td>{formatDuration(row.durationSeconds)}</td>
                <td><span className={`badge ${row.status === 'active' ? 'bg-success' : row.status === 'logged_out' ? 'bg-secondary' : 'bg-warning text-dark'}`}>{row.status === 'logged_out' ? 'Logged out' : row.status === 'expired' ? 'Session expired' : 'Live'}</span></td>
              </tr>)}</tbody>
            </table></div>}
        <p className="text-muted small mb-0">Times are shown in your browser's local time. A missing manual logout is recorded as Session expired using the last heartbeat time.</p>
      </section>
    </div>}

    <p className="text-muted small mt-3 mb-0">Staff accounts are counted under their store and are not treated as separate store registrations. Live means the owner or one of the store&apos;s staff accounts sent a heartbeat within the last 2 minutes.</p>
  </div>;
}
