
import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';

const API_BASE = process.env.REACT_APP_API_URL || 'http://localhost:5000';

const fields = [
  ['name', 'Owner Name', 'text'],
  ['storeName', 'Business / Store Name', 'text'],
  ['email', 'Email Address', 'email'],
  ['mobileNumber', 'Mobile Number', 'tel'],
  ['storeAddress', 'Business Address', 'text'],
  ['city', 'City', 'text'],
  ['state', 'State', 'text'],
  ['pincode', 'Pincode', 'text'],
  ['gstNumber', 'GST Number', 'text']
];

const emptyProfile = {
  name: '',
  storeName: '',
  email: '',
  mobileNumber: '',
  storeAddress: '',
  city: '',
  state: '',
  pincode: '',
  gstNumber: '',
  storeOpeningDate: ''
};

export default function Settings() {
  const { user, updateUser } = useAuth();

  const [form, setForm] = useState(emptyProfile);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user) return;

    setForm(
      Object.fromEntries(
        Object.keys(emptyProfile).map(key => [key, user[key] || ''])
      )
    );
  }, [user]);

  const save = async (event) => {
    event.preventDefault();
    setError('');
    setSuccess('');
    setSaving(true);

    try {
      const response = await axios.put(
        `${API_BASE}/api/auth/profile`,
        form
      );

      updateUser(response.data.user);
      setSuccess('Owner and business profile saved successfully.');
    } catch (err) {
      setError(
        err.response?.data?.message ||
        'Could not save profile. Please try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="container-fluid py-3" style={{ maxWidth: 1050 }}>
      <div className="mb-4">
        <h2 className="fw-bold mb-1">Settings</h2>
        <p className="text-muted mb-0">
          Manage your owner profile and business information.
        </p>
      </div>

      <div className="card border-0 shadow-sm">
        <div className="card-header bg-white py-3">
          <h5 className="mb-0">Owner Profile</h5>
        </div>

        <div className="card-body p-4">
          {error && <div className="alert alert-danger">{error}</div>}
          {success && <div className="alert alert-success">{success}</div>}

          <form onSubmit={save}>
            <div className="row g-3">
              {fields.map(([key, label, type]) => (
                <div className="col-12 col-md-6" key={key}>
                  <label
                    className="form-label fw-semibold"
                    htmlFor={`profile-${key}`}
                  >
                    {label}
                  </label>

                  <input
                    id={`profile-${key}`}
                    className="form-control"
                    type={type}
                    value={form[key] || ''}
                    onChange={e =>
                      setForm(current => ({
                        ...current,
                        [key]: e.target.value
                      }))
                    }
                    required={[
                      'name',
                      'storeName',
                      'email',
                      'mobileNumber',
                      'storeAddress',
                      'city',
                      'state',
                      'pincode'
                    ].includes(key)}
                    maxLength={key === 'gstNumber' ? 15 : undefined}
                  />
                </div>
              ))}

              <div className="col-12 col-md-6">
                <label className="form-label fw-semibold">
                  Store Opening Date
                </label>

                <input
                  type="date"
                  className="form-control"
                  value={
                    form.storeOpeningDate
                      ? String(form.storeOpeningDate).slice(0, 10)
                      : ''
                  }
                  onChange={e =>
                    setForm(current => ({
                      ...current,
                      storeOpeningDate: e.target.value
                    }))
                  }
                />
              </div>

              <div className="col-12 col-md-6">
                <label className="form-label fw-semibold">
                  Username
                </label>

                <input
                  className="form-control"
                  value={user?.username || ''}
                  readOnly
                  disabled
                />
              </div>
            </div>

            <div className="d-flex justify-content-end mt-4">
              <button
                className="btn btn-primary px-4"
                type="submit"
                disabled={saving}
              >
                {saving ? 'Saving...' : 'Save Profile Changes'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
