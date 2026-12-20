import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const initialForm = {
  name: '', username: '', storeName: '', storeOpeningDate: '', email: '', mobileNumber: '', storeAddress: '',
  city: '', state: '', pincode: '', gstNumber: '', password: '', confirmPassword: ''
};

const digitsOnly = (value) => String(value ?? '').replace(/\D/g, '');
const normalizeIndianMobile = (value) => {
  let digits = digitsOnly(value);
  // Accept local 10-digit numbers, or an Indian country code prefix.
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  return digits;
};
const isValidIndianMobile = (value) => /^[6-9]\d{9}$/.test(value);

const Register = () => {
  const [form, setForm] = useState(initialForm);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [profilePhotoData, setProfilePhotoData] = useState('');
  const [profilePhotoError, setProfilePhotoError] = useState('');
  const { register } = useAuth();
  const navigate = useNavigate();

  const handlePhotoChange = (e) => {
    const file = e.target.files?.[0];
    setProfilePhotoError('');
    if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type)) { setProfilePhotoError('Please choose a JPG, JPEG or PNG image.'); e.target.value = ''; return; }
    if (file.size > 2 * 1024 * 1024) { setProfilePhotoError('Photo must be 2 MB or smaller.'); e.target.value = ''; return; }
    const reader = new FileReader();
    reader.onload = () => setProfilePhotoData(String(reader.result || ''));
    reader.onerror = () => setProfilePhotoError('Could not read this image. Please try another file.');
    reader.readAsDataURL(file);
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    let nextValue = value;
    if (name === 'mobileNumber') nextValue = digitsOnly(value).slice(-12);
    if (name === 'pincode') nextValue = digitsOnly(value).slice(0, 6);
    if (name === 'gstNumber') nextValue = value.toUpperCase().slice(0, 15);
    setForm((current) => ({ ...current, [name]: nextValue }));
    if (name === 'mobileNumber') setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (loading) return;
    setError('');

    // Read the live DOM value at submit time. This handles browser autofill
    // even when Chrome did not dispatch a React change event.
    const formElement = e.currentTarget;
    const read = (name) => {
      const element = formElement.elements.namedItem(name);
      return String(element?.value ?? form[name] ?? '').trim();
    };
    const values = Object.fromEntries(Object.keys(initialForm).map((key) => [key, read(key)]));
    const mobileNumber = normalizeIndianMobile(values.mobileNumber);
    const pincode = digitsOnly(values.pincode);

    const requiredFields = [
      ['Full Name', values.name], ['Username', values.username],
      ['Store Name', values.storeName], ['Email Address', values.email],
      ['Mobile Number', values.mobileNumber], ['Store Address', values.storeAddress],
      ['City', values.city], ['State', values.state], ['Pincode', values.pincode],
      ['Password', values.password], ['Confirm Password', values.confirmPassword]
    ];
    const missingField = requiredFields.find(([, value]) => !String(value || '').trim());
    if (missingField) return setError(`${missingField[0]} is required.`);

    if (!/^[a-zA-Z0-9_.-]{3,30}$/.test(values.username)) {
      return setError('Username must be 3-30 characters and use letters, numbers, dot, underscore or hyphen.');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) {
      return setError('Enter a valid email address.');
    }
    if (values.password !== values.confirmPassword) return setError('Passwords do not match.');
    if (values.password.length < 8) return setError('Password must be at least 8 characters long.');
    if (!isValidIndianMobile(mobileNumber)) {
      return setError(`Enter a valid 10-digit Indian mobile number (6–9 start). Digits detected: ${mobileNumber.length}.`);
    }
    if (pincode.length !== 6) return setError('Enter a valid 6-digit pincode.');
    if (values.gstNumber && !/^[0-9A-Z]{15}$/.test(values.gstNumber.toUpperCase())) {
      return setError('GSTIN must contain 15 letters/numbers.');
    }

    setLoading(true);
    try {
      await register({
        name: values.name,
        username: values.username.toLowerCase(),
        storeName: values.storeName,
        storeOpeningDate: values.storeOpeningDate || null,
        email: values.email.toLowerCase(),
        mobileNumber,
        storeAddress: values.storeAddress,
        city: values.city,
        state: values.state,
        pincode,
        gstNumber: values.gstNumber.toUpperCase(),
        password: values.password,
        profilePhotoData
      });
      navigate('/login', { replace: true, state: { registrationSuccess: true } });
    } catch (err) {
      const message = err.response?.data?.message || err.message || 'Registration failed. Please try again.';
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  const field = (label, name, placeholder, options = {}) => (
    <div className={options.col || 'col-12 col-md-6'} key={name}>
      <label className="form-label fw-semibold" htmlFor={`register-${name}`}>
        {label}
        {options.optional
          ? <span className="text-muted fw-normal"> (Optional)</span>
          : <span className="text-danger ms-1" aria-hidden="true">*</span>}
      </label>
      <input
        id={`register-${name}`} type={options.type || 'text'} name={name}
        className="form-control" placeholder={placeholder} value={form[name]}
        onChange={handleChange} required={!options.optional}
        maxLength={options.maxLength} inputMode={options.inputMode}
        autoComplete={options.autoComplete || 'off'}
      />
    </div>
  );

  const passwordField = (label, name, visible, toggle, placeholder) => (
    <div className="col-12 col-md-6" key={name}>
      <label className="form-label fw-semibold" htmlFor={`register-${name}`}>
        {label}<span className="text-danger ms-1" aria-hidden="true">*</span>
      </label>
      <div className="input-group">
        <input id={`register-${name}`} type={visible ? 'text' : 'password'} name={name}
          className="form-control" placeholder={placeholder} value={form[name]}
          onChange={handleChange} required minLength={8} autoComplete="new-password" />
        <button type="button" className="btn btn-outline-secondary password-toggle"
          onClick={toggle} aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          aria-pressed={visible} title={visible ? 'Hide password' : 'Show password'}>
          <span aria-hidden="true">{visible ? '🙈' : '👁️'}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="auth-page">
      <div className="auth-card register-card">
        <div className="text-center mb-4">
          <div style={{ fontSize: '2.5rem' }}>☁️</div>
          <h3>Register Your Store</h3>
          <p className="text-muted mb-0">Create your shop owner account</p>
        </div>

        {error && <div className="alert alert-danger py-2" role="alert">{error}</div>}

        <form onSubmit={handleSubmit} noValidate>
          <div className="text-center mb-3">
            {profilePhotoData ? <img src={profilePhotoData} alt="Owner profile preview" style={{ width: 96, height: 96, borderRadius: '50%', objectFit: 'cover', border: '3px solid #e5eaf3' }} /> : <div aria-label="No profile photo selected" style={{ width: 96, height: 96, borderRadius: '50%', background: '#e9eef8', color: '#8292ad', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 38, border: '3px solid #e5eaf3' }}>👤</div>}
            <div className="mt-2"><label className="form-label fw-semibold" htmlFor="register-profile-photo">Owner Profile Photo <span className="text-muted fw-normal">(Optional · JPG/PNG · Max 2 MB)</span></label><input id="register-profile-photo" type="file" accept=".jpg,.jpeg,.png,image/jpeg,image/png" className="form-control" onChange={handlePhotoChange} /></div>
            {profilePhotoError && <div className="text-danger small mt-1">{profilePhotoError}</div>}
          </div>
          <div className="row g-3">
            {field('Full Name', 'name', 'Enter owner name', { autoComplete: 'name' })}
            {field('Username', 'username', 'Create a username', { autoComplete: 'username' })}
            {field('Store Name', 'storeName', 'Enter shop name')}
            {field('Store Opening Date', 'storeOpeningDate', '', { type: 'date', optional: true })}
            {field('Email Address', 'email', 'Enter business email', { type: 'email', autoComplete: 'email' })}
            {field('Mobile Number', 'mobileNumber', '10-digit contact number', {
              inputMode: 'numeric', maxLength: 12, autoComplete: 'tel'
            })}
            {field('Store Address', 'storeAddress', 'Enter shop address', { col: 'col-12', autoComplete: 'street-address' })}
            {field('City', 'city', 'Enter shop city', { autoComplete: 'address-level2' })}
            {field('State', 'state', 'Enter shop state', { autoComplete: 'address-level1' })}
            {field('Pincode', 'pincode', '6-digit postal code', { inputMode: 'numeric', maxLength: 6, autoComplete: 'postal-code' })}
            {field('GST Number', 'gstNumber', 'Enter 15-character GSTIN', { optional: true, maxLength: 15 })}
            {passwordField('Password', 'password', showPassword, () => setShowPassword((v) => !v), 'Create password (min. 8 characters)')}
            {passwordField('Confirm Password', 'confirmPassword', showConfirmPassword, () => setShowConfirmPassword((v) => !v), 'Re-enter password')}
          </div>

          <button type="submit" className="btn btn-primary btn-lg w-100 mt-4"
            style={{ background: 'linear-gradient(135deg, #1a237e, #1565c0)', border: 'none' }} disabled={loading}>
            {loading ? <><span className="spinner-border spinner-border-sm me-2" />Creating Account...</> : 'Create Account'}
          </button>
        </form>

        <p className="text-center mt-3 mb-0">Already registered? <Link to="/login" className="text-primary fw-semibold">Sign In</Link></p>
      </div>
    </div>
  );
};

export default Register;
