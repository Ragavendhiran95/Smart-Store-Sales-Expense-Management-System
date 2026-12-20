import React, { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import axios from 'axios';

const ResetPassword = () => {
  const { token } = useParams();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    if (password.length < 6) return setError('Password must be at least 6 characters long.');
    if (password !== confirmPassword) return setError('Passwords do not match.');
    setLoading(true);
    try {
      await axios.post(`/api/auth/reset-password/${encodeURIComponent(token)}`, { password });
      navigate('/login', { replace: true, state: { passwordReset: true } });
    } catch (err) {
      setError(err.response?.data?.message || 'Could not reset password. Please request a new link.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="text-center mb-4">
          <div style={{ fontSize: '2.5rem' }}>🔑</div>
          <h3>Set New Password</h3>
          <p className="text-muted mb-0">Choose a new password for your store account.</p>
        </div>
        {error && <div className="alert alert-danger py-2">{error}</div>}
        <form onSubmit={handleSubmit}>
          <div className="mb-3">
            <label className="form-label fw-semibold">New Password</label>
            <input type="password" className="form-control form-control-lg" placeholder="At least 6 characters" value={password} onChange={(e) => setPassword(e.target.value)} minLength={6} autoComplete="new-password" required />
          </div>
          <div className="mb-4">
            <label className="form-label fw-semibold">Confirm New Password</label>
            <input type="password" className="form-control form-control-lg" placeholder="Re-enter new password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} minLength={6} autoComplete="new-password" required />
          </div>
          <button type="submit" className="btn btn-primary btn-lg w-100" style={{ background: 'linear-gradient(135deg, #1a237e, #1565c0)', border: 'none' }} disabled={loading}>
            {loading ? 'Updating...' : 'Update Password'}
          </button>
        </form>
        <p className="text-center mt-3 mb-0"><Link to="/login" className="text-primary fw-semibold">Back to Sign In</Link></p>
      </div>
    </div>
  );
};

export default ResetPassword;
