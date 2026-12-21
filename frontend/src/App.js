import React, { useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import 'bootstrap/dist/css/bootstrap.min.css';
import './App.css';

import Login from './pages/Login';
import Register from './pages/Register';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import Dashboard from './pages/Dashboard';
import Products from './pages/Products';
import Sales from './pages/Sales';
import CustomerSalesHistory from './pages/CustomerSalesHistory';
import NewSale from './pages/NewSale';
import Reports from './pages/Reports';
import Staff from './pages/Staff';
import Salesforce from './pages/Salesforce';
import Customers from './pages/Customers';
import Settings from './pages/Settings';
import TermsConditions from './pages/TermsConditions';
import AdminDashboard from './pages/AdminDashboard';
import Navbar from './components/Navbar';
import Sidebar from './components/Sidebar';

const AppLayout = ({ children, loading }) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  return (
  <div className={`app-layout ${mobileMenuOpen ? 'mobile-menu-open' : ''} ${sidebarCollapsed ? 'sidebar-is-collapsed' : ''}`}>
    <Sidebar isOpen={mobileMenuOpen} onClose={() => setMobileMenuOpen(false)} collapsed={sidebarCollapsed} onToggle={() => setSidebarCollapsed(v => !v)} />
    {mobileMenuOpen && <button type="button" className="mobile-sidebar-backdrop" aria-label="Close navigation menu" onClick={() => setMobileMenuOpen(false)} />}
    <div className="main-content">
      <Navbar onMenuClick={() => setMobileMenuOpen(value => !value)} />
      <div className="page-content">
        {loading ? (
          <div className="d-flex justify-content-center align-items-center" style={{ minHeight: '70vh' }}>
            <div className="spinner-border text-primary" />
          </div>
        ) : (
          children
        )}
      </div>
    </div>
  </div>
  );
};

const PrivateRoute = ({ children, roles }) => {
  const { user, loading } = useAuth();
  if (!user && !loading) return <Navigate to="/login" replace />;
  if (user && user.role === 'admin' && (!roles || !roles.includes('admin'))) return <Navigate to="/admin" replace />;
  if (user && roles && !roles.includes(user.role)) return <Navigate to={user.role === 'admin' ? '/admin' : user.role === 'staff' ? '/sales/new' : '/dashboard'} replace />;
  return <AppLayout loading={loading && !user}>{children}</AppLayout>;
};

const PublicRoute = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading && !user) {
    return (
      <div
        className="d-flex justify-content-center align-items-center vh-100"
        style={{ backgroundColor: '#f0f2f5' }}
      >
        <div className="spinner-border text-primary" />
      </div>
    );
  }
  return !user ? children : <Navigate to={user.role === 'admin' ? '/admin' : user.role === 'staff' ? '/sales/new' : '/dashboard'} replace />;
};

function RoleHome() {
  const { user, loading } = useAuth();
  if (loading) return null;
  return <Navigate to={user?.role === 'admin' ? '/admin' : user?.role === 'staff' ? '/sales/new' : user ? '/dashboard' : '/login'} replace />;
}

function App() {
  return (
    <AuthProvider>
      <Router>
        <Routes>
          <Route path="/login" element={<PublicRoute><Login /></PublicRoute>} />
          <Route path="/register" element={<PublicRoute><Register /></PublicRoute>} />
          <Route path="/forgot-password" element={<PublicRoute><ForgotPassword /></PublicRoute>} />
          <Route path="/reset-password/:token" element={<PublicRoute><ResetPassword /></PublicRoute>} />
          <Route path="/admin" element={<PrivateRoute roles={['admin']}><AdminDashboard /></PrivateRoute>} />
          <Route path="/dashboard" element={<PrivateRoute roles={['owner']}><Dashboard /></PrivateRoute>} />
          <Route path="/products" element={<PrivateRoute><Products /></PrivateRoute>} />
          <Route path="/sales" element={<PrivateRoute roles={['owner']}><Sales /></PrivateRoute>} />
          <Route path="/sales/customer/:customerId" element={<PrivateRoute roles={['owner']}><CustomerSalesHistory /></PrivateRoute>} />
          <Route path="/sales/new" element={<PrivateRoute><NewSale /></PrivateRoute>} />
          <Route path="/customers" element={<PrivateRoute roles={['owner']}><Customers /></PrivateRoute>} />
          <Route path="/reports" element={<PrivateRoute roles={['owner']}><Reports /></PrivateRoute>} />
          <Route path="/staff" element={<PrivateRoute roles={['owner']}><Staff /></PrivateRoute>} />
          <Route path="/settings" element={<PrivateRoute roles={['owner']}><Settings /></PrivateRoute>} />
          <Route path="/terms" element={<PrivateRoute roles={['owner']}><TermsConditions /></PrivateRoute>} />
          <Route path="/salesforce" element={<PrivateRoute roles={['owner']}><Salesforce /></PrivateRoute>} />
          <Route path="/" element={<RoleHome />} />
        </Routes>
      </Router>
    </AuthProvider>
  );
}

export default App;