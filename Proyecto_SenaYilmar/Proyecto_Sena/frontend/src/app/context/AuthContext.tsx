import { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import {
  login as apiLogin,
  register as apiRegister,
  getMe,
  ApiUser,
  RegisterData,
  verifyLoginOTP,
  clearAllTokens,
} from '../services/api';

import {
  getValidAccessToken,
  isSessionInactive,
  isTokenExpired,
  purgeLegacyLocalStorageSession,
  readRawAccessToken,
  getLastActivityTime,
  touchActivity,
} from '../utils/sessionManager';

export { clearAllTokens } from '../services/api';

// ─── Types ───────────────────────────────────────────────────────────────────

export interface AuthContextType {
  user: ApiUser | null;
  token?: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  loading: boolean; // Alias seguro para compatibilidad
  login: (credentials: any) => Promise<ApiUser>;
  register: (data: RegisterData) => Promise<void>;
  logout: (reason?: string) => Promise<void>;
  updateUser: (user: ApiUser) => void;
  executeLogout: (redirectUrl?: string) => void;
  executeFullLogout: (redirectUrl?: string) => void;
}

// ─── Default Context Seguro (Previene "Cannot read properties of null") ─────────

const defaultAuthContext: AuthContextType = {
  user: null,
  token: null,
  isAuthenticated: false,
  isLoading: true,
  loading: true,
  login: async () => { throw new Error('AuthProvider no está inicializado.'); },
  register: async () => { throw new Error('AuthProvider no está inicializado.'); },
  logout: async () => {},
  updateUser: () => {},
  executeLogout: () => {},
  executeFullLogout: () => {},
};

export const AuthContext = createContext<AuthContextType>(defaultAuthContext);

/**
 * Hook estándar para consumir el contexto de autenticación.
 * Retorna siempre una instancia segura garantizando que nunca arroje undefined ni null.
 */
export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  return context || defaultAuthContext;
}

// ─── Namespaces de Sesión ───────────────────────────────────────────────────

export const SESSION_NAMESPACES = {
  ADMIN: 'worklex_session_admin',
  INSTRUCTOR: 'worklex_session_instructor',
  STUDENT: 'worklex_session_student',
} as const;

export function getSessionNamespace(role?: string): 'worklex_session_admin' | 'worklex_session_instructor' | 'worklex_session_student' {
  const r = (role || '').toLowerCase();
  if (r.includes('admin') || r.includes('superadmin')) return SESSION_NAMESPACES.ADMIN;
  if (r.includes('teacher') || r.includes('instructor') || r.includes('docente') || r.includes('monitor')) return SESSION_NAMESPACES.INSTRUCTOR;
  return SESSION_NAMESPACES.STUDENT;
}

// ─── Rutina de Logout Definitiva ─────────────────────────────────────────────

export const executeLogout = (redirectUrl: string = '/login?logout=success'): void => {
  try {
    sessionStorage.clear();
    localStorage.removeItem('accessToken');
    localStorage.removeItem('access_token');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('refresh_token');
    localStorage.removeItem('token');
    localStorage.removeItem('user');

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistrations().then((regs) => {
        regs.forEach((r) => r.unregister());
      }).catch(() => {});
    }

    if (typeof window !== 'undefined' && 'caches' in window) {
      caches.keys().then((keys) => {
        keys.forEach((k) => caches.delete(k));
      }).catch(() => {});
    }

    if (typeof document !== 'undefined' && document.cookie) {
      document.cookie.split(";").forEach((c) => {
        document.cookie = c
          .replace(/^ +/, "")
          .replace(/=.*/, "=;expires=" + new Date().toUTCString() + ";path=/");
      });
    }

    if (typeof window !== 'undefined' && (window as any).axios?.defaults?.headers?.common) {
      delete (window as any).axios.defaults.headers.common['Authorization'];
    }
  } finally {
    if (typeof window !== 'undefined') {
      window.location.replace(redirectUrl);
    }
  }
};

export const logout = executeLogout;
export const executeFullLogout = executeLogout;

type SessionDropReason = 'idle_timeout' | 'session_expired' | null;
let initialSessionDropReason: SessionDropReason = null;

function evaluateStoredSession(): SessionDropReason {
  purgeLegacyLocalStorageSession();
  const raw = readRawAccessToken();
  if (!raw) return null;
  if (isSessionInactive()) return 'idle_timeout';
  if (isTokenExpired(raw)) return 'session_expired';
  return null;
}

// ─── Provider ────────────────────────────────────────────────────────────────

interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  // Estado inicial con isLoading: true para proteger rutas privadas
  const [user, setUser] = useState<ApiUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Verificación estricta de token y sesión contra el backend (/api/auth/me/)
  useEffect(() => {
    let isMounted = true;

    const checkAuth = async () => {
      // 1. Sesión descartada al cargar (token vencido / inactividad)
      const dropReason = evaluateStoredSession();
      if (dropReason || initialSessionDropReason) {
        initialSessionDropReason = null;
        clearAllTokens();
        if (isMounted) {
          setUser(null);
          setToken(null);
          setIsAuthenticated(false);
          setIsLoading(false);
        }
        if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
          window.location.href = `/login?reason=${dropReason || 'session_expired'}`;
        }
        return;
      }

      const clientToken = typeof window !== 'undefined' ? getValidAccessToken() : null;

      // 2. Si no hay token en el cliente, finalizar como no autenticado de inmediato
      if (!clientToken) {
        clearAllTokens();
        [SESSION_NAMESPACES.ADMIN, SESSION_NAMESPACES.INSTRUCTOR, SESSION_NAMESPACES.STUDENT].forEach((ns) => {
          sessionStorage.removeItem(ns);
        });
        ['userName', 'userRole', 'userId', 'userEmail', 'userProgram', 'roles', 'userAvatar'].forEach((k) => {
          sessionStorage.removeItem(k);
        });
        if (isMounted) {
          setUser(null);
          setToken(null);
          setIsAuthenticated(false);
          setIsLoading(false);
        }
        const pathname = typeof window !== 'undefined' ? window.location.pathname : '';
        const isPublicRoute = pathname === '/' || pathname === '/login' || pathname === '/register' || pathname === '/recover' || pathname.startsWith('/reset-password');
        if (!isPublicRoute && typeof window !== 'undefined') {
          window.location.href = '/login?reason=session_expired';
        }
        return;
      }

      // 3. Hidratación optimista desde storage mientras se valida con el servidor
      try {
        const cachedUserRaw = sessionStorage.getItem('user') || localStorage.getItem('user');
        if (cachedUserRaw && isMounted) {
          const cachedUser = JSON.parse(cachedUserRaw);
          if (cachedUser && cachedUser.id) {
            setUser(cachedUser);
            setToken(clientToken);
            setIsAuthenticated(true);
          }
        }
      } catch {
        // ignore parse error
      }

      // 4. Validación fidedigna con el backend
      try {
        const userData = await getMe();
        if (!userData || !userData.id) {
          throw new Error('Respuesta de usuario inválida desde /api/auth/me/');
        }

        const activeNs = getSessionNamespace(userData.role);
        const sessionPayload = JSON.stringify({
          token: clientToken,
          user: userData,
          role: userData.role,
          timestamp: Date.now(),
        });
        sessionStorage.setItem(activeNs, sessionPayload);
        sessionStorage.setItem('user', JSON.stringify(userData));
        localStorage.setItem('user', JSON.stringify(userData));
        localStorage.setItem('accessToken', clientToken);

        [SESSION_NAMESPACES.ADMIN, SESSION_NAMESPACES.INSTRUCTOR, SESSION_NAMESPACES.STUDENT].forEach((ns) => {
          if (ns !== activeNs) sessionStorage.removeItem(ns);
        });

        if (isMounted) {
          const storedAvatar = sessionStorage.getItem('userAvatar') || '';
          setUser({ ...userData, avatar: userData.avatar || storedAvatar });
          setToken(clientToken);
          setIsAuthenticated(true);
        }

        sessionStorage.setItem('userName', userData.name);
        sessionStorage.setItem('userRole', userData.role);
        sessionStorage.setItem('userId', userData.id);
        sessionStorage.setItem('userEmail', userData.email || '');
        if (userData.active_role) {
          sessionStorage.setItem('active_role', userData.active_role);
          sessionStorage.setItem('activeRole', userData.active_role);
        }
        if (userData.roles) {
          sessionStorage.setItem('roles', JSON.stringify(userData.roles));
        }
        const isDual = Boolean(userData.is_dual_role || userData.isDualRole);
        sessionStorage.setItem('is_dual_role', String(isDual));
        sessionStorage.setItem('isDualRole', String(isDual));
        if (userData.avatar) {
          sessionStorage.setItem('userAvatar', userData.avatar);
        }
        sessionStorage.setItem('userPermissions', JSON.stringify(userData.permissions || {}));
        sessionStorage.setItem('userProgram', userData.program || '');
        if (userData.enrolledPrograms) {
          sessionStorage.setItem('userEnrolledPrograms', JSON.stringify(userData.enrolledPrograms));
        }
      } catch (error: any) {
        console.warn('[AuthContext] Sesión expirada o error al consultar /api/auth/me/:', error);
        clearAllTokens();
        [SESSION_NAMESPACES.ADMIN, SESSION_NAMESPACES.INSTRUCTOR, SESSION_NAMESPACES.STUDENT].forEach((ns) => {
          sessionStorage.removeItem(ns);
        });
        ['userName', 'userRole', 'userId', 'userEmail', 'userProgram', 'roles', 'userAvatar'].forEach((k) => {
          sessionStorage.removeItem(k);
        });
        if (isMounted) {
          setUser(null);
          setToken(null);
          setIsAuthenticated(false);
        }
        const pathname = typeof window !== 'undefined' ? window.location.pathname : '';
        const isPublicRoute = pathname === '/' || pathname === '/login' || pathname === '/register' || pathname === '/recover' || pathname.startsWith('/reset-password');
        if (!isPublicRoute && typeof window !== 'undefined') {
          window.location.href = '/login?reason=session_expired';
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    checkAuth();
    return () => {
      isMounted = false;
    };
  }, []);

  // Sincronización entre pestañas
  useEffect(() => {
    const handleStorageEvent = async (e: StorageEvent) => {
      if (e.key === 'auth_sync_event') {
        if (!e.newValue) return;
        try {
          const syncData = JSON.parse(e.newValue);
          if (syncData.type === 'logout' || syncData.type === 'idle_timeout') {
            setUser(null);
            setToken(null);
            setIsAuthenticated(false);
            clearAllTokens();
            if (window.location.pathname !== '/login' && window.location.pathname !== '/register' && window.location.pathname !== '/') {
              window.location.href = syncData.type === 'idle_timeout' ? '/login?reason=idle_timeout' : '/login';
            }
          } else if (syncData.type === 'login') {
            if (syncData.userId && syncData.userId !== user?.id) {
              try {
                const refreshedUser = await getMe();
                setUser(refreshedUser);
                setIsAuthenticated(true);
              } catch {
                setUser(null);
                setToken(null);
                setIsAuthenticated(false);
                window.location.href = '/login';
              }
            }
          }
        } catch {
          // ignore
        }
      }

      if (e.key === 'accessToken' && !e.newValue) {
        setUser(null);
        setToken(null);
        setIsAuthenticated(false);
        clearAllTokens();
        if (window.location.pathname !== '/login' && window.location.pathname !== '/register' && window.location.pathname !== '/') {
          window.location.href = '/login';
        }
      }
    };

    window.addEventListener('storage', handleStorageEvent);
    return () => window.removeEventListener('storage', handleStorageEvent);
  }, [user]);

  // Login institucional atómico y consistente
  const login = async (credentials: any): Promise<ApiUser> => {
    setIsLoading(true);
    clearAllTokens();
    setUser(null);
    setToken(null);
    setIsAuthenticated(false);

    try {
      const response = (credentials?.otp_email && credentials?.otp_code)
        ? await verifyLoginOTP(credentials.otp_email, credentials.otp_code)
        : await apiLogin(credentials);

      // Persistencia atómica y síncrona inmediata en storage antes de actualizar estado React
      sessionStorage.setItem('accessToken', response.access);
      sessionStorage.setItem('refreshToken', response.refresh);
      localStorage.setItem('accessToken', response.access);
      localStorage.setItem('refreshToken', response.refresh);
      touchActivity();

      const cleanUser: ApiUser = {
        ...response.user,
        avatar: response.user.avatar || '',
      };

      const activeNs = getSessionNamespace(cleanUser.role);
      const sessionPayload = JSON.stringify({
        token: response.access,
        user: cleanUser,
        role: cleanUser.role,
        timestamp: Date.now(),
      });
      sessionStorage.setItem(activeNs, sessionPayload);
      sessionStorage.setItem('user', JSON.stringify(cleanUser));
      localStorage.setItem('user', JSON.stringify(cleanUser));

      [SESSION_NAMESPACES.ADMIN, SESSION_NAMESPACES.INSTRUCTOR, SESSION_NAMESPACES.STUDENT].forEach((ns) => {
        if (ns !== activeNs) sessionStorage.removeItem(ns);
      });

      sessionStorage.setItem('userName', cleanUser.name);
      sessionStorage.setItem('userRole', cleanUser.role);
      sessionStorage.setItem('userId', cleanUser.id);
      sessionStorage.setItem('userEmail', cleanUser.email || '');
      if (cleanUser.avatar) {
        sessionStorage.setItem('userAvatar', cleanUser.avatar);
      }
      sessionStorage.setItem('userPermissions', JSON.stringify(cleanUser.permissions || {}));
      if (cleanUser.program) {
        sessionStorage.setItem('userProgram', cleanUser.program);
      }
      if (cleanUser.enrolledPrograms && cleanUser.enrolledPrograms.length > 0) {
        sessionStorage.setItem('userEnrolledPrograms', JSON.stringify(cleanUser.enrolledPrograms));
      }

      // Confirmar en memoria
      setUser(cleanUser);
      setToken(response.access);
      setIsAuthenticated(true);
      setIsLoading(false);

      try {
        sessionStorage.setItem(
          'auth_sync_event',
          JSON.stringify({
            type: 'login',
            userId: cleanUser.id,
            timestamp: Date.now(),
          })
        );
      } catch {
        // ignore
      }

      return cleanUser;
    } catch (err) {
      setIsLoading(false);
      console.error('[AuthContext] Error durante login:', err);
      throw err;
    }
  };

  // Registro institucional atómico
  const register = async (data: RegisterData): Promise<void> => {
    setIsLoading(true);
    clearAllTokens();
    setUser(null);
    setToken(null);
    setIsAuthenticated(false);

    try {
      const response = await apiRegister(data);

      sessionStorage.setItem('accessToken', response.access);
      sessionStorage.setItem('refreshToken', response.refresh);
      localStorage.setItem('accessToken', response.access);
      localStorage.setItem('refreshToken', response.refresh);
      touchActivity();

      const activeNs = getSessionNamespace(response.user.role);
      sessionStorage.setItem(
        activeNs,
        JSON.stringify({
          token: response.access,
          user: response.user,
          role: response.user.role,
          timestamp: Date.now(),
        })
      );
      sessionStorage.setItem('user', JSON.stringify(response.user));
      localStorage.setItem('user', JSON.stringify(response.user));

      [SESSION_NAMESPACES.ADMIN, SESSION_NAMESPACES.INSTRUCTOR, SESSION_NAMESPACES.STUDENT].forEach((ns) => {
        if (ns !== activeNs) sessionStorage.removeItem(ns);
      });

      sessionStorage.setItem('userName', response.user.name);
      sessionStorage.setItem('userRole', response.user.role);
      sessionStorage.setItem('userId', response.user.id);
      sessionStorage.setItem('userPermissions', JSON.stringify(response.user.permissions || {}));
      sessionStorage.setItem('userProgram', response.user.program || '');

      setUser(response.user);
      setToken(response.access);
      setIsAuthenticated(true);
      setIsLoading(false);

      try {
        sessionStorage.setItem(
          'auth_sync_event',
          JSON.stringify({
            type: 'login',
            userId: response.user.id,
            timestamp: Date.now(),
          })
        );
      } catch {
        // ignore
      }
    } catch (err) {
      setIsLoading(false);
      throw err;
    }
  };

  // Logout estricto
  const logoutCallback = useCallback(async (reason?: string) => {
    setUser(null);
    setToken(null);
    setIsAuthenticated(false);
    setIsLoading(false);

    try {
      sessionStorage.setItem(
        'auth_sync_event',
        JSON.stringify({
          type: reason === 'idle_timeout' ? 'idle_timeout' : 'logout',
          timestamp: Date.now(),
        })
      );
    } catch {
      // ignore
    }

    const targetUrl = reason === 'idle_timeout' ? '/login?reason=idle_timeout' : '/login?logout=success';
    executeLogout(targetUrl);
  }, []);

  // 1. Destrucción en beforeunload
  useEffect(() => {
    const handleBeforeUnload = () => {
      try {
        sessionStorage.clear();
        localStorage.removeItem('token');
        localStorage.removeItem('access_token');
        localStorage.removeItem('user');
      } catch {
        // ignore
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, []);

  // 2. Auto-logout por inactividad tras 15 minutos sin registrar eventos
  useEffect(() => {
    if (!user) return;

    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const performAutoLogout = () => {
      logoutCallback('idle_timeout');
    };

    const resetTimer = () => {
      touchActivity();
      if (timeoutId) clearTimeout(timeoutId);
      timeoutId = setTimeout(performAutoLogout, 15 * 60 * 1000); // 15 minutos
    };

    const events: (keyof WindowEventMap)[] = ['mousedown', 'keydown', 'scroll'];
    events.forEach((evt) => {
      window.addEventListener(evt, resetTimer, { passive: true });
    });

    const last = getLastActivityTime();
    const remaining = last ? Math.max(0, 15 * 60 * 1000 - (Date.now() - last)) : 15 * 60 * 1000;
    timeoutId = setTimeout(performAutoLogout, remaining);

    return () => {
      if (timeoutId) clearTimeout(timeoutId);
      events.forEach((evt) => {
        window.removeEventListener(evt, resetTimer);
      });
    };
  }, [user, logoutCallback]);

  const updateUser = (updatedUser: ApiUser) => {
    const storedAvatar = sessionStorage.getItem('userAvatar') || '';
    const finalAvatar = updatedUser.avatar !== undefined ? updatedUser.avatar : storedAvatar;
    const mergedUser = { ...updatedUser, avatar: finalAvatar };

    setUser(mergedUser);
    setIsAuthenticated(true);
    sessionStorage.setItem('user', JSON.stringify(mergedUser));
    localStorage.setItem('user', JSON.stringify(mergedUser));
    sessionStorage.setItem('userName', updatedUser.name);
    sessionStorage.setItem('userRole', updatedUser.role);
    sessionStorage.setItem('userId', updatedUser.id);
    if (finalAvatar) {
      sessionStorage.setItem('userAvatar', finalAvatar);
    } else {
      sessionStorage.removeItem('userAvatar');
    }
    sessionStorage.setItem('userPermissions', JSON.stringify(updatedUser.permissions));
    sessionStorage.setItem('userProgram', updatedUser.program || '');
    if (updatedUser.enrolledPrograms) {
      sessionStorage.setItem('userEnrolledPrograms', JSON.stringify(updatedUser.enrolledPrograms));
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated,
        isLoading,
        loading: isLoading,
        login,
        register,
        logout: logoutCallback,
        updateUser,
        executeLogout,
        executeFullLogout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export default AuthContext;
