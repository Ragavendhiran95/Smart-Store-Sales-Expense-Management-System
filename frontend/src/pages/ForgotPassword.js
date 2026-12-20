import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';

const ForgotPassword = () => {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [resetUrl, setResetUrl] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    setResetUrl('');
    setLoading(true);
    try {
      const response = await axios.post('/api/auth/forgot-password', { email });
      setMessage(response.data.message || 'If an account exists for that email, reset instructions have been created.');
      if (response.data.developmentResetUrl) setResetUrl(response.data.developmentResetUrl);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not process your request. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="text-center mb-4">
          <div style={{ fontSize: '2.5rem' }}>🔐</div>
          <h3>Forgot Password?</h3>
          <p className="text-muted mb-0">Enter your account email to reset your password.</p>
        </div>
        {error && <div className="alert alert-danger py-2">{error}</div>}
        {message && <div className="alert alert-success py-2">{message}</div>}
        <form onSubmit={handleSubmit}>
          <div className="mb-3">
            <label className="form-label fw-semibold">Email Address</label>
            <input type="email" className="form-control form-control-lg" placeholder="Enter registered email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <button type="submit" className="btn btn-primary btn-lg w-100" style={{ background: 'linear-gradient(135deg, #1a237e, #1565c0)', border: 'none' }} disabled={loading}>
            {loading ? 'Please wait...' : 'Send Reset Link'}
          </button>
        </form>
        {resetUrl && (
          <div className="alert alert-info mt-3 mb-0">
            <strong>Local development reset link</strong>
            <p className="small mb-2">This link is shown only while running locally. It expires in 15 minutes and can be used once.</p>
            <a href={resetUrl} className="text-break">Open password reset page</a>
          </div>
        )}
        <p className="text-center mt-3 mb-0"><Link to="/login" className="text-primary fw-semibold">Back to Sign In</Link></p>
      </div>
    </div>
  );
};

export default ForgotPassword;
