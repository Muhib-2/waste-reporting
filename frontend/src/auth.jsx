import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, USING_FAKE } from './api.js';

const AuthContext = createContext(null);

function loadUser() {
  try { return JSON.parse(localStorage.getItem('user')); } catch { return null; }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(loadUser);
  const [notice, setNotice] = useState('');

  const logout = useCallback(() => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setUser(null);
  }, []);

  async function login(email, password) {
    const { token, user } = await api.login(email, password);
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(user));
    setUser(user);
    setNotice('');
    return user;
  }

  // Refresh the stored user from the server, so a new role or area shows without logging in again.
  const refreshUser = useCallback(async () => {
    if (USING_FAKE || !localStorage.getItem('token')) return;
    try {
      const me = await api.me();
      localStorage.setItem('user', JSON.stringify(me));
      setUser(me);
    } catch {
      // auth:expired (below) handles an invalid session
    }
  }, []);

  useEffect(() => { refreshUser(); }, [refreshUser]);

  // Any request that finds the session invalid (expired token, disabled account) logs out.
  useEffect(() => {
    const onExpired = (e) => {
      logout();
      setNotice(e.detail === 'Account disabled' ? 'Your account has been disabled. Contact the administrator.' : 'Your session has ended. Please log in again.');
    };
    window.addEventListener('auth:expired', onExpired);
    return () => window.removeEventListener('auth:expired', onExpired);
  }, [logout]);

  return (
    <AuthContext.Provider value={{ user, login, logout, refreshUser, notice, clearNotice: () => setNotice('') }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
