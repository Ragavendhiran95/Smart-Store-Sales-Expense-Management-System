import React from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const links = [
  { to: '/dashboard', label: 'Dashboard', icon: '◈', owner: true },
  { to: '/products', label: 'Inventory', icon: '▦' },
  { to: '/sales/new', label: 'Create Bill', icon: '＋' },
  { to: '/sales', label: 'Bill History', icon: '▤', owner: true },
  { to: '/customers', label: 'Customers', icon: '♧', owner: true },
  { to: '/reports', label: 'Reports & Analytics', icon: '⌁', owner: true },
  { to: '/staff', label: 'Staff Management', icon: '♙', owner: true },
  { to: '/settings', label: 'Settings', icon: '⚙', owner: true },
  { to: '/terms', label: 'Terms & Conditions', icon: '§', owner: true },
];

export default function Sidebar({ isOpen = false, onClose = () => {}, collapsed = false, onToggle = () => {} }) {
  const { user } = useAuth();
  const staff = user?.role === 'staff';
  const admin = user?.role === 'admin';
  const adminLinks = [{ to: '/admin', label: 'Admin Dashboard', icon: '◈' }];
  const photo = user?.profilePhotoUrl ? `${process.env.REACT_APP_API_URL || 'http://localhost:5000'}${user.profilePhotoUrl}` : '';
  return <aside className={`sidebar ${isOpen ? 'sidebar-open' : ''} ${collapsed ? 'sidebar-collapsed' : ''}`}>
    <div className="sidebar-brand">
      <div className="brand-mark">S<span>✦</span></div>
      <div className="brand-copy"><strong>SMART STORE</strong><small>CLOUD POS · BUSINESS SUITE</small></div>
      <button className="sidebar-collapse" onClick={onToggle} aria-label="Collapse sidebar">‹</button>
    </div>
    <div className="sidebar-section-label">{admin ? 'ADMINISTRATION' : 'WORKSPACE'}</div>
    <nav className="sidebar-nav">
      {(admin ? adminLinks : links.filter(item => !item.owner || !staff)).map(item => <NavLink key={item.to} to={item.to} end className={({isActive}) => `nav-link ${isActive ? 'active' : ''}`} onClick={onClose} title={item.label}>
        <span className="nav-icon">{item.icon}</span><span className="nav-label">{item.label}</span>{item.to === '/sales/new' && <span className="nav-live-dot" />}
      </NavLink>)}
      {staff && <div className="sidebar-staff-note">Staff workspace<br/><span>Inventory access · View only</span></div>}
    </nav>
    <div className="sidebar-bottom">
      <div className="sidebar-profile-avatar">{photo ? <img src={photo} alt="Profile" /> : <span>{(user?.name || 'U').slice(0,1).toUpperCase()}</span>}</div>
      <div className="sidebar-profile-copy"><strong>{user?.name || 'Store user'}</strong><small>{admin ? 'SUPER ADMIN' : staff ? `STAFF · ${user?.staffId || ''}` : 'STORE OWNER'}</small></div>
      <span className="profile-status" />
    </div>
  </aside>;
}
