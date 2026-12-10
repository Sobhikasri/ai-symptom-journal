import { createContext, useContext, useState, useCallback } from 'react';
import api from '../api/axios';

const AuthContext = createContext(null);

function clearStoredAuth() {
  try {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
  } catch {
    // Ignore storage errors in restricted environments
  }
}

function loadStoredUser() {
  try {
    const token = localStorage.getItem('token');
    const stored = localStorage.getItem('user');
    if (!token || token === 'undefined' || token === 'null' || !token.trim() || !stored) {
      clearStoredAuth();
      return null;
    }

    const parsed = JSON.parse(stored);
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      Array.isArray(parsed) ||
      (typeof parsed.id !== 'number' && typeof parsed.id !== 'string') ||
      typeof parsed.name !== 'string'
    ) {
      clearStoredAuth();
      return null;
    }

    return parsed;
  } catch {
    clearStoredAuth();
    return null;
  }
}

function persistAuth(data) {
  const token = data?.access_token || data?.token;
  if (!token || data?.user_id == null || typeof data?.name !== 'string') {
    throw new Error('Invalid authentication response');
  }
  const userObj = { id: data.user_id, name: data.name };
  localStorage.setItem('token', token);
  localStorage.setItem('user', JSON.stringify(userObj));
  return userObj;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(loadStoredUser);

  const login = useCallback(async (email, password) => {
    const form = new URLSearchParams();
    form.append('username', email);
    form.append('password', password);
    const { data } = await api.post('/auth/login', form, {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
    });
    setUser(persistAuth(data));
  }, []);

  const register = useCallback(async (name, email, password) => {
    const { data } = await api.post('/auth/register', { name, email, password });
    setUser(persistAuth(data));
  }, []);

  const logout = useCallback(() => {
    clearStoredAuth();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);