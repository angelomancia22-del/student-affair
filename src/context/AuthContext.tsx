import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  generateSafeId,
  getDeviceSummary,
  recordAuditLog,
} from '../lib/audit';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  DEFAULT_ROLE_CATALOG,
  PermissionKey,
  RoleId,
  UserProfile,
} from '../types/rbac';

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  signingIn: boolean;
  signingOut: boolean;
  authError: string | null;
  sessionId: string | null;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  hasPermission: (perm: PermissionKey) => boolean;
  isAdmin: boolean;
  isStaff: boolean;
  isAuditor: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const activeSessionRef = useRef<string | null>(null);
  const loginLoggedForUidRef = useRef<string | null>(null);

  const ensureUserProfileAndSession = useCallback(async (user: User, isExplicitLogin: boolean) => {
    const userPath = `users/${user.uid}`;
    const userRef = doc(db, 'users', user.uid);

    let resolvedRole: RoleId = 'student';
    try {
      const snap = await getDoc(userRef);
      const isBootstrap =
        user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() &&
        user.emailVerified;

      if (!snap.exists()) {
        resolvedRole = isBootstrap ? 'super_admin' : 'student';
        const defaultPerms = DEFAULT_ROLE_CATALOG[resolvedRole].permissions;
        await setDoc(userRef, {
          uid: user.uid,
          email: user.email || `${user.uid}@portal.edu`,
          role: resolvedRole,
          permissions: defaultPerms,
          status: 'active',
          department: isBootstrap ? 'System Governance' : 'General Student Body',
          lastLoginAt: serverTimestamp(),
          lastActiveAt: serverTimestamp(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const existingData = snap.data() as UserProfile;
        resolvedRole = existingData.role || 'student';
        if (isExplicitLogin) {
          await updateDoc(userRef, {
            lastLoginAt: serverTimestamp(),
            lastActiveAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, userPath);
    }

    if (isExplicitLogin || !activeSessionRef.current) {
      const sid = generateSafeId('ses');
      activeSessionRef.current = sid;
      setSessionId(sid);
      try {
        await setDoc(doc(db, 'sessions', sid), {
          id: sid,
          uid: user.uid,
          role: resolvedRole,
          status: 'online',
          deviceSummary: getDeviceSummary(),
          loginAt: serverTimestamp(),
          lastActivityAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `sessions/${sid}`);
      }

      if (loginLoggedForUidRef.current !== `${user.uid}:${sid}`) {
        loginLoggedForUidRef.current = `${user.uid}:${sid}`;
        await recordAuditLog({
          actorRole: resolvedRole,
          actionType: 'AUTH_LOGIN',
          resourceType: 'auth',
          resourceId: sid,
          summary: `Authenticated session established (${getDeviceSummary()})`,
          newState: `role=${resolvedRole}; status=online`,
          severity: 'info',
        });
      }
    }
  }, []);

  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        activeSessionRef.current = null;
        setSessionId(null);
        loginLoggedForUidRef.current = null;
        setAuthReady(true);
        return;
      }

      if (!user.emailVerified) {
        setAuthError('A verified email address is required to access the system.');
        setAuthReady(true);
        return;
      }

      setAuthError(null);
      try {
        await ensureUserProfileAndSession(user, false);
      } catch (err) {
        console.error(err);
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsubscribeAuth();
  }, [ensureUserProfileAndSession]);

  useEffect(() => {
    if (!authReady || !firebaseUser?.uid || !firebaseUser.emailVerified) return;

    const uid = firebaseUser.uid;
    const profilePath = `users/${uid}`;
    const unsubscribeProfile = onSnapshot(
      doc(db, 'users', uid),
      (snapshot) => {
        if (snapshot.exists()) {
          setProfile(snapshot.data() as UserProfile);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, profilePath);
      },
    );

    return () => unsubscribeProfile();
  }, [authReady, firebaseUser]);

  const signIn = useCallback(async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (cred.user && cred.user.emailVerified) {
        await ensureUserProfileAndSession(cred.user, true);
      }
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'Authentication could not be completed.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
    } finally {
      setSigningIn(false);
    }
  }, [ensureUserProfileAndSession]);

  const signOut = useCallback(async () => {
    if (signingOut) return;
    setSigningOut(true);
    const currentRole: RoleId = profile?.role || 'student';
    const currentSid = activeSessionRef.current;

    try {
      if (auth.currentUser && currentSid) {
        await updateDoc(doc(db, 'sessions', currentSid), {
          status: 'logged_out',
          lastActivityAt: serverTimestamp(),
          logoutAt: serverTimestamp(),
        }).catch(() => undefined);

        await recordAuditLog({
          actorRole: currentRole,
          actionType: 'AUTH_LOGOUT',
          resourceType: 'auth',
          resourceId: currentSid,
          summary: 'User initiated security sign-out and closed active session',
          previousState: 'status=online',
          newState: 'status=logged_out',
          severity: 'info',
        }).catch(() => undefined);
      }
    } finally {
      activeSessionRef.current = null;
      setSessionId(null);
      loginLoggedForUidRef.current = null;
      await firebaseSignOut(auth);
      setProfile(null);
      setSigningOut(false);
    }
  }, [profile?.role, signingOut]);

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
      firebaseUser,
      profile,
      authReady,
      signingIn,
      signingOut,
      authError,
      sessionId,
      signIn,
      signOut,
      hasPermission,
      isAdmin,
      isStaff,
      isAuditor,
    }),
    [
      firebaseUser,
      profile,
      authReady,
      signingIn,
      signingOut,
      authError,
      sessionId,
      signIn,
      signOut,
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
