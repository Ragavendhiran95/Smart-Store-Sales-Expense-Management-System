import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const Login = () => {
  const [form, setForm] = useState({ identifier: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const handleChange = e => setForm({ ...form, [e.target.name]: e.target.value });

  const handleSubmit = async e => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const loggedInUser = await login(form.identifier, form.password);
      navigate(loggedInUser.role === 'admin' ? '/admin' : loggedInUser.role === 'staff' ? '/sales/new' : '/dashboard', { replace: true });
    } catch (err) {
      setError(err.response?.data?.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="text-center mb-4">
          <img src="/smart-store-logo.png" alt="Smart Store logo" style={{ width: '112px', height: '112px', objectFit: 'contain', display: 'block', margin: '0 auto 0.5rem' }} />
          <h3>Smart Store Sales & Expense Management System</h3>
          <p className="text-muted mb-0">Simple billing, sales and stock management for your shop</p>
        </div>

        {location.state?.registrationSuccess && (
          <div className="alert alert-info py-2" role="status">
            Registration submitted! Your store is now waiting for Super Admin approval. You can sign in after approval.
          </div>
        )}
        {error && <div className="alert alert-danger py-2">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="mb-3">
            <label className="form-label fw-semibold">Email Address / Staff ID / Username</label>
            <input
              type="text"
              name="identifier"
              className="form-control form-control-lg"
              placeholder="Enter email, Staff ID (e.g. STF001) or username"
              value={form.identifier}
              onChange={handleChange}
              required
            />
          </div>
          <div className="mb-2">
            <label className="form-label fw-semibold">Password</label>
            <div className="position-relative">
              <input
                type={showPassword ? 'text' : 'password'}
                name="password"
                className="form-control form-control-lg"
                style={{ paddingRight: '3rem' }}
                placeholder="Enter password"
                value={form.password}
                onChange={handleChange}
                autoComplete="current-password"
                required
              />
              <button
                type="button"
                className="btn btn-link text-secondary p-0 border-0"
                onClick={() => setShowPassword(visible => !visible)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                title={showPassword ? 'Hide password' : 'Show password'}
                style={{
                  position: 'absolute',
                  right: '14px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  lineHeight: 1,
                  textDecoration: 'none',
                  zIndex: 5
                }}
              >
                {showPassword ? (
                  <svg xmlns="http://www.w3.org/2000/svg" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M3 3l18 18" />
                    <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
                    <path d="M9.9 5.2A10.8 10.8 0 0 1 12 5c5 0 8.3 4.5 9 7-.3 1.1-1.1 2.4-2.3 3.5" />
                    <path d="M6.6 6.6C4.6 7.8 3.4 9.8 3 12c.7 2.5 4 7 9 7 1 0 2-.2 2.9-.6" />
                  </svg>
                ) : (
                  <svg xmlns="http://www.w3.org/2000/svg" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                )}
              </button>
            </div>
          </div>
          <div className="text-end mb-3">
            <Link to="/forgot-password" className="text-primary fw-semibold small">Forgot password?</Link>
          </div>
          <button
            type="submit"
            className="btn btn-primary btn-lg w-100"
            style={{ background: 'linear-gradient(135deg, #1a237e, #1565c0)', border: 'none' }}
            disabled={loading}
          >
            {loading ? <><span className="spinner-border spinner-border-sm me-2" />Signing in...</> : 'Sign In'}
          </button>
        </form>

        <p className="text-center mt-3 mb-0">
          Don't have an account? <Link to="/register" className="text-primary fw-semibold">Register Store</Link>
        </p>
      </div>
    </div>
  );
};

export default Login;
