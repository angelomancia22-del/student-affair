import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { apiFetch, setAuthToken, subscribeToStream } from '../lib/api';
import { PermissionKey, UserProfile } from '../types/rbac';

interface BootstrapStatus {
  adminClaimed: boolean;
  envPasscodeConfigured: boolean;
}

interface AuthResponse {
  token: string;
  sessionId: string;
  user: UserProfile;
}

interface AuthContextValue {
  profile: UserProfile | null;
  authReady: boolean;
  bootstrapStatus: BootstrapStatus;
  signingIn: boolean;
  signingOut: boolean;
  authError: string | null;
  sessionId: string | null;
  streamTick: number;
  signIn: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, department: string) => Promise<void>;
  bootstrapAdmin: (email: string, password: string, department: string) => Promise<void>;
  signOut: () => Promise<void>;
  clearAuthError: () => void;
  hasPermission: (perm: PermissionKey) => boolean;
  isAdmin: boolean;
  isStaff: boolean;
  isAuditor: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [bootstrapStatus, setBootstrapStatus] = useState<BootstrapStatus>({
    adminClaimed: true,
    envPasscodeConfigured: false,
  });
  const [signingIn, setSigningIn] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [streamTick, setStreamTick] = useState(0);

  const loadBootstrapStatus = useCallback(async () => {
    try {
      const status = await apiFetch<BootstrapStatus>('/api/auth/bootstrap-status');
      setBootstrapStatus(status);
    } catch {
      // Keep safe defaults
    } finally {
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    void loadBootstrapStatus();
  }, [loadBootstrapStatus]);

  const handleSessionExpired = useCallback(() => {
    setAuthToken(null);
    setProfile(null);
    setSessionId(null);
    setAuthError('Your session was closed or expired. Please sign in again.');
  }, []);

  // Subscribe to SSE live events while authenticated
  useEffect(() => {
    if (!profile || !sessionId) return;

    const unsubscribe = subscribeToStream(
      (topic) => {
        setStreamTick((t) => t + 1);
        if (topic === 'users') {
          apiFetch<{ user: UserProfile; sessionId: string }>('/api/auth/me')
            .then((data) => {
              setProfile(data.user);
            })
            .catch(() => {
              handleSessionExpired();
            });
        }
      },
      handleSessionExpired,
    );

    return () => unsubscribe();
  }, [profile?.uid, sessionId, handleSessionExpired]);

  const signIn = useCallback(async (email: string, password: string) => {
    setSigningIn(true);
    setAuthError(null);
    try {
      const res = await apiFetch<AuthResponse>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setAuthToken(res.token);
      setSessionId(res.sessionId);
      setProfile(res.user);
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Sign-in failed.');
    } finally {
      setSigningIn(false);
    }
  }, []);

  const register = useCallback(
    async (email: string, password: string, department: string) => {
      setSigningIn(true);
      setAuthError(null);
      try {
        const res = await apiFetch<AuthResponse>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ email, password, department }),
        });
        setAuthToken(res.token);
        setSessionId(res.sessionId);
        setProfile(res.user);
      } catch (error) {
        setAuthError(
          error instanceof Error ? error.message : 'Account registration failed.',
        );
      } finally {
        setSigningIn(false);
      }
    },
    [],
  );

  const bootstrapAdmin = useCallback(
    async (email: string, password: string, department: string) => {
      setSigningIn(true);
      setAuthError(null);
      try {
        const res = await apiFetch<AuthResponse>('/api/auth/bootstrap-admin', {
          method: 'POST',
          body: JSON.stringify({ email, password, department }),
        });
        setAuthToken(res.token);
        setSessionId(res.sessionId);
        setProfile(res.user);
        setBootstrapStatus({ adminClaimed: true, envPasscodeConfigured: false });
      } catch (error) {
        setAuthError(
          error instanceof Error
            ? error.message
            : 'Administrator setup could not be completed.',
        );
        void loadBootstrapStatus();
      } finally {
        setSigningIn(false);
      }
    },
    [loadBootstrapStatus],
  );

  const signOut = useCallback(async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    } finally {
      setAuthToken(null);
      setSessionId(null);
      setProfile(null);
      setSigningOut(false);
      void loadBootstrapStatus();
    }
  }, [signingOut, loadBootstrapStatus]);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const hasPermission = useCallback(
    (perm: PermissionKey) => {
      if (!profile || profile.status !== 'active') return false;
      if (profile.role === 'super_admin') return true;
      return profile.permissions.includes(perm);
    },
    [profile],
  );

  const isAdmin = useMemo(
    () => Boolean(profile?.status === 'active' && profile.role === 'super_admin'),
    [profile],
  );

  const isStaff = useMemo(
    () =>
      Boolean(
        profile?.status === 'active' &&
          (profile.role === 'super_admin' ||
            profile.role === 'sas_officer' ||
            profile.role === 'faculty_reviewer'),
      ),
    [profile],
  );

  const isAuditor = useMemo(
    () =>
      Boolean(
        profile?.status === 'active' &&
          (profile.role === 'super_admin' || profile.role === 'auditor'),
      ),
    [profile],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      profile,
      authReady,
      bootstrapStatus,
      signingIn,
      signingOut,
      authError,
      sessionId,
      streamTick,
      signIn,
      register,
      bootstrapAdmin,
      signOut,
      clearAuthError,
      hasPermission,
      isAdmin,
      isStaff,
      isAuditor,
    }),
    [
      profile,
      authReady,
      bootstrapStatus,
      signingIn,
      signingOut,
      authError,
      sessionId,
      streamTick,
      signIn,
      register,
      bootstrapAdmin,
      signOut,
      clearAuthError,
      hasPermission,
      isAdmin,
      isStaff,
      isAuditor,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
