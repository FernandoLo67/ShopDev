import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import * as authApi from '../api/auth';

const AuthContext = createContext();

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(() => localStorage.getItem('token'));
  const [loading, setLoading] = useState(true);

  // Validacion del token al montar. Se lee de localStorage aqui dentro
  // para que el efecto corra una sola vez y no dependa del estado.
  useEffect(() => {
    const almacenado = localStorage.getItem('token');

    if (!almacenado) {
      setLoading(false);
      return;
    }

    authApi
      .getMe()
      .then((res) => setUser(res.data))
      .catch(() => {
        localStorage.removeItem('token');
        setToken(null);
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  // El interceptor de axios emite este evento cuando el backend responde 401.
  // Cerramos sesion en memoria para que la UI reaccione sin recargar.
  useEffect(() => {
    const manejarSesionExpirada = () => {
      setToken(null);
      setUser(null);
    };

    window.addEventListener('auth:sesion-expirada', manejarSesionExpirada);
    return () =>
      window.removeEventListener('auth:sesion-expirada', manejarSesionExpirada);
  }, []);

  const login = useCallback(async (email, password) => {
    const res = await authApi.login(email, password);
    const { user: userData, token: jwt } = res.data;
    localStorage.setItem('token', jwt);
    setToken(jwt);
    setUser(userData);
    return userData;
  }, []);

  const register = useCallback(async (nombre, email, password) => {
    const res = await authApi.register(nombre, email, password);
    return res;
  }, []);

  // Al cambiar la contrasena el servidor invalida los tokens anteriores y
  // devuelve uno nuevo: hay que guardarlo o la siguiente peticion daria 401.
  const updateProfile = useCallback(async (cambios) => {
    const res = await authApi.updateMe(cambios);
    const { user: userData, token: jwt } = res.data;
    localStorage.setItem('token', jwt);
    setToken(jwt);
    setUser(userData);
    return userData;
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem('token');
    setToken(null);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, token, loading, login, register, logout, updateProfile }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return context;
}
