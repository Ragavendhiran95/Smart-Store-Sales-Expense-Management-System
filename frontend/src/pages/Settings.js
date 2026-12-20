import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';

const API_BASE = process.env.REACT_APP_API_URL || 'http://localhost:5000';
const fields = [
  ['name', 'Owner Name', 'text'], ['storeName', 'Business / Store Name', 'text'],
  ['email', 'Email Address', 'email'], ['mobileNumber', 'Mobile Number', 'tel'],
  ['storeAddress', 'Business Address', 'text'], ['city', 'City', 'text'],
  ['state', 'State', 'text'], ['pincode', 'Pincode', 'text'], ['gstNumber', 'GST Number', 'text']
];
const emptyProfile = { name: '', storeName: '', email: '', mobileNumber: '', storeAddress: '', city: '', state: '', pincode: '', gstNumber: '', storeOpeningDate: '' };
const placeholder = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120' viewBox='0 0 120 120'%3E%3Ccircle cx='60' cy='60' r='60' fill='%23e9eef8'/%3E%3Ccircle cx='60' cy='45' r='20' fill='%2395a3bd'/%3E%3Cpath d='M18 112c3-25 18-38 42-38s39 13 42 38' fill='%2395a3bd'/%3E%3C/svg%3E";

export default function Settings() {
  const { user, updateUser } = useAuth();
  const [form, setForm] = useState(emptyProfile);
  const [photoData, setPhotoData] = useState('');
  const [removePhoto, setRemovePhoto] = useState(false);
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user) return;
    setForm(Object.fromEntries(Object.keys(emptyProfile).map(k => [k, user[k] || ''])));
    setPreview(user.profilePhotoUrl ? `${API_BASE}${user.profilePhotoUrl}` : '');
  }, [user]);

  const choosePhoto = (event) => {
    const file = event.target.files?.[0];
    setError(''); setSuccess('');
    if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type)) { setError('Choose a JPG, JPEG or PNG image.'); event.target.value = ''; return; }
    if (file.size > 2 * 1024 * 1024) { setError('Photo must be 2 MB or smaller.'); event.target.value = ''; return; }
    const reader = new FileReader();
    reader.onload = () => { setPhotoData(String(reader.result || '')); setPreview(String(reader.result || '')); setRemovePhoto(false); };
    reader.onerror = () => setError('Could not read the selected image.');
    reader.readAsDataURL(file);
  };

  const save = async (event) => {
    event.preventDefault(); setError(''); setSuccess(''); setSaving(true);
    try {
      const payload = { ...form, profilePhotoData: photoData || undefined, removeProfilePhoto: removePhoto };
      const response = await axios.put(`${API_BASE}/api/auth/profile`, payload);
      updateUser(response.data.user);
      setPhotoData(''); setRemovePhoto(false);
      setPreview(response.data.user.profilePhotoUrl ? `${API_BASE}${response.data.user.profilePhotoUrl}` : '');
      setSuccess('Owner and business profile saved successfully.');
    } catch (err) { setError(err.response?.data?.message || 'Could not save profile. Please try again.'); }
    finally { setSaving(false); }
  };

  return <div className="container-fluid py-3" style={{ maxWidth: 1050 }}>
    <div className="mb-4"><h2 className="fw-bold mb-1">Settings</h2><p className="text-muted mb-0">Manage your owner profile and business information.</p></div>
    <div className="card border-0 shadow-sm"><div className="card-header bg-white py-3"><h5 className="mb-0">Owner Profile</h5></div>
      <div className="card-body p-4">
        {error && <div className="alert alert-danger">{error}</div>}{success && <div className="alert alert-success">{success}</div>}
        <form onSubmit={save}>
          <div className="d-flex flex-column flex-sm-row align-items-center gap-3 mb-4">
            <img src={preview || placeholder} alt="Owner profile" style={{ width: 116, height: 116, borderRadius: '50%', objectFit: 'cover', border: '4px solid #edf1f7' }} />
            <div><h6 className="mb-1">Profile Photo</h6><p className="text-muted small mb-2">JPG, JPEG or PNG · Maximum 2 MB</p>
              <div className="d-flex flex-wrap gap-2"><label className="btn btn-outline-primary btn-sm mb-0">Upload / Change Photo<input type="file" accept=".jpg,.jpeg,.png,image/jpeg,image/png" hidden onChange={choosePhoto} /></label>
                {(user?.profilePhotoUrl || photoData) && <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => { setPhotoData(''); setPreview(''); setRemovePhoto(true); }}>Remove Photo</button>}</div>
            </div>
          </div>
          <div className="row g-3">
            {fields.map(([key, label, type]) => <div className="col-12 col-md-6" key={key}><label className="form-label fw-semibold" htmlFor={`profile-${key}`}>{label}</label><input id={`profile-${key}`} className="form-control" type={type} value={form[key] || ''} onChange={e => setForm(current => ({ ...current, [key]: e.target.value }))} required={['name','storeName','email','mobileNumber','storeAddress','city','state','pincode'].includes(key)} maxLength={key === 'gstNumber' ? 15 : undefined} /></div>)}
            <div className="col-12 col-md-6"><label className="form-label fw-semibold">Store Opening Date</label><input type="date" className="form-control" value={form.storeOpeningDate ? String(form.storeOpeningDate).slice(0,10) : ''} onChange={e => setForm(current => ({ ...current, storeOpeningDate: e.target.value }))} /></div>
            <div className="col-12 col-md-6"><label className="form-label fw-semibold">Username</label><input className="form-control" value={user?.username || ''} readOnly disabled /></div>
          </div>
          <div className="d-flex justify-content-end mt-4"><button className="btn btn-primary px-4" type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save Profile Changes'}</button></div>
        </form>
      </div>
    </div>
  </div>;
}
