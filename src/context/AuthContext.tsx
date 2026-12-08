import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { apiFetch, setActorUid, subscribeToStream } from '../lib/api';
import { PermissionKey, UserProfile } from '../types/rbac';

interface WorkspaceContextResponse {
  actor: UserProfile;
  accounts: UserProfile[];
}

interface AuthContextValue {
  profile: UserProfile | null;
  accounts: UserProfile[];
  authReady: boolean;
  switchingRole: boolean;
  streamTick: number;
  switchRole: (uid: string) => Promise<void>;
  refreshContext: () => Promise<void>;
  hasPermission: (perm: PermissionKey) => boolean;
  isAdmin: boolean;
  isStaff: boolean;
  isAuditor: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [accounts, setAccounts] = useState<UserProfile[]>([]);
  const [authReady, setAuthReady] = useState(false);
  const [switchingRole, setSwitchingRole] = useState(false);
  const [streamTick, setStreamTick] = useState(0);

  const refreshContext = useCallback(async () => {
    try {
      const data = await apiFetch<WorkspaceContextResponse>('/api/workspace/context');
      setActorUid(data.actor.uid);
      setProfile(data.actor);
      setAccounts(data.accounts);
    } catch {
      // Retain existing context if transient network error occurs
    } finally {
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    void refreshContext();
  }, [refreshContext]);

  // Subscribe to SSE live events across the open workspace
  useEffect(() => {
    if (!authReady) return;

    const unsubscribe = subscribeToStream((topic) => {
      setStreamTick((t) => t + 1);
      if (topic === 'users' || topic === 'roles') {
        void refreshContext();
      }
    });

    return () => unsubscribe();
  }, [authReady, refreshContext]);

  const switchRole = useCallback(
    async (uid: string) => {
      if (!uid || switchingRole) return;
      setSwitchingRole(true);
      try {
        setActorUid(uid);
        await apiFetch<{ actor: UserProfile }>('/api/workspace/switch-role', {
          method: 'POST',
          body: JSON.stringify({ uid }),
        });
        await refreshContext();
        setStreamTick((t) => t + 1);
      } finally {
        setSwitchingRole(false);
      }
    },
    [switchingRole, refreshContext],
  );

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
      accounts,
      authReady,
      switchingRole,
      streamTick,
      switchRole,
      refreshContext,
      hasPermission,
      isAdmin,
      isStaff,
      isAuditor,
    }),
    [
      profile,
      accounts,
      authReady,
      switchingRole,
      streamTick,
      switchRole,
      refreshContext,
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
