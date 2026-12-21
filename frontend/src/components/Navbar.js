import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Navbar({ onMenuClick = () => {} }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [now, setNow] = useState(new Date());
  const [profileOpen, setProfileOpen] = useState(false);
  useEffect(() => { const timer = setInterval(() => setNow(new Date()), 30000); return () => clearInterval(timer); }, []);
  const photo = user?.profilePhotoUrl ? `${process.env.REACT_APP_API_URL || 'http://localhost:5000'}${user.profilePhotoUrl}` : '';
  const signOut = () => { logout(); navigate('/login'); };
  return <header className="top-navbar">
    <div className="navbar-left-group">
      <button type="button" className="mobile-menu-toggle" onClick={onMenuClick} aria-label="Open navigation menu">☰</button>
      <div className="topbar-context"><span className="topbar-kicker">YOUR BUSINESS AT A GLANCE</span><span className="topbar-date">{now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span></div>
    </div>
    <div className="navbar-right-group">
      <div className="topbar-clock"><span className="clock-pulse" />{now.toLocaleTimeString('en-IN', {hour:'2-digit',minute:'2-digit'})}</div>
      <div className="profile-menu-wrap">
        <button className="profile-menu-trigger" onClick={() => setProfileOpen(v => !v)} aria-expanded={profileOpen}>
          <span className="navbar-avatar">{photo ? <img src={photo} alt="" /> : (user?.name || 'U').slice(0,1).toUpperCase()}</span>
          <span className="navbar-user-copy"><strong>{user?.name || 'Account'}</strong><small>{user?.role === 'admin' ? 'SUPER ADMIN' : user?.role === 'staff' ? 'STAFF MEMBER' : 'OWNER ACCOUNT'}</small></span><span className="profile-chevron">⌄</span>
        </button>
        {profileOpen && <div className="profile-dropdown"><div className="dropdown-identity"><strong>{user?.name}</strong><small>{user?.email || user?.role}</small></div>{user?.role === 'owner' && <button onClick={() => {navigate('/settings');setProfileOpen(false);}}>⚙ &nbsp; Account settings</button>}<button className="dropdown-logout" onClick={signOut}>↗ &nbsp; Sign out</button></div>}
      </div>
    </div>
  </header>;
}
