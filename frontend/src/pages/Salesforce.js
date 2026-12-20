import React, { useState, useEffect } from 'react';
import axios from 'axios';

const Salesforce = () => {
  const [status, setStatus] = useState(() => {
    try {
      const saved = sessionStorage.getItem('vercel_sync_status');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [syncResult, setSyncResult] = useState(null);
  const [loading, setLoading] = useState(!status);

  useEffect(() => { fetchStatus(); }, []);

  const fetchStatus = async () => {
    try {
      const res = await axios.get('/api/salesforce/status');
      setStatus(res.data);
      sessionStorage.setItem('vercel_sync_status', JSON.stringify(res.data));
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const testConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await axios.get('/api/salesforce/test');
      setTestResult(res.data);
    } catch (err) {
      setTestResult({ success: false, error: err.response?.data?.message || err.message });
    } finally {
      setTesting(false);
    }
  };

  const syncAll = async () => {
    if (!window.confirm('Sync all unsynced sales to Vercel cloud?')) return;
    setSyncing(true);
    setSyncResult(null);
    try {
      const res = await axios.post('/api/salesforce/sync-all');
      setSyncResult(res.data);
      fetchStatus();
    } catch (err) {
      setSyncResult({ message: err.response?.data?.message || 'Sync failed', synced: 0, failed: 0 });
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div style={{ minHeight: '85vh' }}>
      <div className="page-header">
        <h4>{'\u25B2'} Vercel Integration</h4>
        <p className="text-muted mb-0">Manage &amp; monitor your Smart Store deployment and cloud sync on Vercel</p>
      </div>

      {/* Flow diagram */}
      <div className="card mb-4" style={{ border: 'none', borderRadius: 12, background: 'linear-gradient(135deg, #e3f2fd, #f3e5f5)', boxShadow: '0 2px 12px rgba(0,0,0,0.08)' }}>
        <div className="card-body p-4">
          <h6 className="fw-bold mb-3">{'\uD83D\uDD04'} Vercel Sync Flow</h6>
          <div className="d-flex align-items-center flex-wrap gap-2">
            {[
              { icon: '\uD83D\uDED2', label: 'New Sale\n(Smart Store)' },
              { arrow: true },
              { icon: '\uD83D\uDCBB', label: 'Git Push\n(Source Code)' },
              { arrow: true },
              { icon: '\u25B2', label: 'Vercel Build\n(Frontend / API)' },
              { arrow: true },
              { icon: '\uD83C\uDF10', label: 'Live Edge\n(Production URL)' },
              { arrow: true },
              { icon: '\uD83D\uDCCA', label: 'Cloud Sync\n(Live Status)' },
            ].map((step, i) => (
              step.arrow
                ? <span key={i} className="fw-bold text-primary fs-5">{'\u2192'}</span>
                : (
                  <div key={i} className="text-center px-3 py-2 rounded" style={{ background: 'rgba(255,255,255,0.8)', minWidth: 90 }}>
                    <div style={{ fontSize: '1.5rem' }}>{step.icon}</div>
                    <small className="text-muted" style={{ whiteSpace: 'pre-line', fontSize: '0.7rem' }}>{step.label}</small>
                  </div>
                )
            ))}
          </div>
        </div>
      </div>

      {/* Vercel Config Banner */}
      {status && !status.sfEnabled && (
        <div className="alert alert-warning">
          <h6 className="fw-bold">{'\u26A0\uFE0F'} Vercel Environment Not Configured</h6>
          <p className="mb-2">Set these environment variables in your Vercel Project Settings &amp; <code>backend/.env</code>:</p>
          <pre className="bg-dark text-light p-3 rounded mb-0" style={{ fontSize: '0.8rem' }}>
{`REACT_APP_API_URL=https://your-backend-url.vercel.app
MONGO_URI=your_mongodb_connection_string
JWT_SECRET=your_jwt_secret
SF_LOGIN_URL=https://login.salesforce.com
SF_CLIENT_ID=your_connected_app_consumer_key
SF_CLIENT_SECRET=your_connected_app_consumer_secret`}
          </pre>
          <hr />
          <p className="mb-0 small">
            <strong>Deploy on Vercel:</strong> Open{' '}
            <a href="https://vercel.com/dashboard" target="_blank" rel="noreferrer">
              vercel.com/dashboard
            </a>{' '}
            {'\u2192'} Import Git Repository {'\u2192'} Settings {'\u2192'} Environment Variables
          </p>
        </div>
      )}

      {testResult && (
        <div className={`alert ${testResult.success ? 'alert-success' : 'alert-danger'}`}>
          {testResult.success ? 'Vercel endpoint connection successful.' : `Connection failed: ${testResult.error}`}
        </div>
      )}

      {syncResult && (
        <div className="alert alert-secondary">
          {syncResult.message} (Synced: {syncResult.synced ?? 0}, Failed: {syncResult.failed ?? 0})
        </div>
      )}

      {/* Sync Status Cards */}
      <div className="row g-3 mb-4">
        <div className="col-6 col-md-3">
          <div className="card text-center p-3" style={{ borderLeft: '4px solid #1976d2' }}>
            <h4 className="mb-0 fw-bold">{loading && !status ? '...' : (status?.total || 0)}</h4>
            <small className="text-muted">Total Sales</small>
          </div>
        </div>
        <div className="col-6 col-md-3">
          <div className="card text-center p-3" style={{ borderLeft: '4px solid #388e3c' }}>
            <h4 className="mb-0 fw-bold text-success">{loading && !status ? '...' : (status?.synced || 0)}</h4>
            <small className="text-muted">Synced to Cloud</small>
          </div>
        </div>
        <div className="col-6 col-md-3">
          <div className="card text-center p-3" style={{ borderLeft: '4px solid #f57c00' }}>
            <h4 className="mb-0 fw-bold text-warning">{loading && !status ? '...' : (status?.unsynced || 0)}</h4>
            <small className="text-muted">Pending Sync</small>
          </div>
        </div>
        <div className="col-6 col-md-3">
          <div className="card text-center p-3" style={{ borderLeft: '4px solid #7b1fa2' }}>
            <h4 className="mb-0 fw-bold" style={{ color: status?.sfEnabled ? '#388e3c' : '#1976d2' }}>
              {loading && !status ? '...' : (status?.sfEnabled ? 'Active' : 'Vercel')}
            </h4>
            <small className="text-muted">Vercel Status</small>
          </div>
        </div>
      </div>

      {/* Actions */}
      <div className="card mb-4">
        <div className="card-body">
          <h6 className="fw-bold mb-3">{'\uD83D\uDD27'} Actions</h6>
          <div className="d-flex flex-wrap gap-2">
            <button className="btn btn-outline-primary" onClick={testConnection} disabled={testing}>
              {testing ? 'Testing...' : 'Test Connection'}
            </button>
            <button className="btn btn-primary" onClick={syncAll} disabled={syncing}>
              {syncing ? 'Syncing...' : `Sync All Pending (${status?.unsynced || 0})`}
            </button>
          </div>
        </div>
      </div>

      {/* Setup Guide */}
      <div className="card">
        <div className="card-body">
          <h6 className="fw-bold mb-3">{'\uD83D\uDCCB'} Vercel Setup Guide {'\u2014'} Step by Step</h6>
          <ol className="mb-0 small">
            <li>Push your project code to <strong>GitHub</strong></li>
            <li>Sign in at <strong>vercel.com/dashboard</strong> and click <strong>Add New &rarr; Project</strong></li>
            <li>Select your repository and configure Root Directory (<code>cloud-stock-frontend</code> if needed)</li>
            <li>Add environment variables under <strong>Project Settings &rarr; Environment Variables</strong></li>
            <li>Click <strong>Deploy</strong> to build and publish on Vercel</li>
            <li>Click &ldquo;Test Connection&rdquo; above to verify backend connectivity</li>
            <li>Click &ldquo;Sync All Pending&rdquo; to sync pending sales records</li>
          </ol>
        </div>
      </div>
    </div>
  );
};

export default Salesforce;