import React, { createContext, useState, useEffect, useContext } from 'react';
import axios from 'axios';

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [token, setToken] = useState(() => localStorage.getItem('token'));
  const [loading, setLoading] = useState(() => !localStorage.getItem('user') && Boolean(localStorage.getItem('token')));

  useEffect(() => {
    if (token) {
      axios.defaults.headers.common['Authorization'] = `Bearer ${token}`;
      fetchUser();
    } else {
      localStorage.removeItem('user');
      setLoading(false);
    }
  }, [token]);

  // Update store presence while an owner or staff account is signed in.
  // The backend maps staff heartbeats to their parent store owner.
  useEffect(() => {
    if (!token || !user || !['owner', 'staff'].includes(user.role)) return undefined;

    const sendHeartbeat = () => {
      axios.post('/api/presence/heartbeat').catch(() => {
        // Temporary network failures are harmless; the dashboard expires old heartbeats.
      });
    };

    sendHeartbeat();
    const heartbeatTimer = setInterval(sendHeartbeat, 30000);
    return () => clearInterval(heartbeatTimer);
  }, [token, user?.role]);

  const fetchUser = async () => {
    try {
      const res = await axios.get('/api/auth/me');
      setUser(res.data);
      localStorage.setItem('user', JSON.stringify(res.data));
    } catch (err) {
      logout();
    } finally {
      setLoading(false);
    }
  };

  const login = async (identifier, password) => {
    const res = await axios.post('/api/auth/login', { identifier, password });
    const { token: newToken, user: userData } = res.data;
    localStorage.setItem('token', newToken);
    localStorage.setItem('user', JSON.stringify(userData));
    axios.defaults.headers.common['Authorization'] = `Bearer ${newToken}`;
    setToken(newToken);
    setUser(userData);
    return userData;
  };

  const register = async (registrationData) => {
    const res = await axios.post('/api/auth/register', registrationData);
    // Do not authenticate after registration. The user must sign in explicitly.
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    delete axios.defaults.headers.common['Authorization'];
    setToken(null);
    setUser(null);
    setLoading(false);
    return res.data;
  };

  const updateUser = (nextUser) => {
    setUser(nextUser);
    localStorage.setItem('user', JSON.stringify(nextUser));
  };

  const logout = () => {
    const currentToken = localStorage.getItem('token');
    if (currentToken) {
      axios.post('/api/presence/logout', {}, {
        headers: { Authorization: `Bearer ${currentToken}` }
      }).catch(() => {
        // If the browser is offline, the server will mark the session expired after heartbeats stop.
      });
    }
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    delete axios.defaults.headers.common['Authorization'];
    setToken(null);
    setUser(null);
    setLoading(false);
  };

  return (
    <AuthContext.Provider value={{ user, token, loading, login, register, logout, updateUser, refreshUser: fetchUser }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
export default AuthContext;