/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  Activity,
  Bell,
  ClipboardList,
  FilePlus2,
  LogOut,
  Menu,
  ShieldAlert,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginView } from './components/LoginView';
import { AnalyticsDashboard } from './components/AnalyticsDashboard';
import { ComplaintsModule } from './components/ComplaintsModule';
import { NotificationsView } from './components/NotificationsView';
import { AdminRbacConsole } from './components/AdminRbacConsole';
import { AuditLogsView } from './components/AuditLogsView';
import { SystemBackground } from './components/SystemBackground';
import { db, handleFirestoreError, OperationType } from './lib/firebase';
import { DEFAULT_ROLE_CATALOG } from './types/rbac';

type NavTab = 'analytics' | 'complaints' | 'notifications' | 'audit' | 'rbac';

const TAB_TITLES: Record<NavTab, string> = {
  analytics: 'Real-Time Overview',
  complaints: 'Concern Records',
  notifications: 'Notifications',
  audit: 'Audit Trail',
  rbac: 'Roles & Permissions',
};

function WorkspaceShell() {
  const {
    firebaseUser,
    profile,
    authReady,
    signOut,
    signingOut,
    hasPermission,
    isAdmin,
  } = useAuth();
  const [activeTab, setActiveTab] = useState<NavTab>('analytics');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openCreateConcern, setOpenCreateConcern] = useState(false);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  useEffect(() => {
    if (!authReady || !firebaseUser?.uid || !profile) return;

    const q = query(
      collection(db, 'notifications'),
      where('recipientUid', '==', firebaseUser.uid),
      where('isRead', '==', false),
      limit(50),
    );

    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        setUnreadNotifications(snap.size);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'notifications');
      },
    );

    return () => unsubscribe();
  }, [authReady, firebaseUser?.uid, profile]);

  if (!authReady) {
    return (
      <div className="relative min-h-screen flex items-center justify-center p-6">
        <div className="w-full max-w-sm bg-white/90 backdrop-blur-md border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="h-5 w-48 bg-slate-100 rounded animate-pulse" />
          <div className="h-4 w-full bg-slate-100 rounded animate-pulse" />
          <div className="h-10 w-full bg-slate-100 rounded-lg animate-pulse" />
        </div>
      </div>
    );
  }

  if (!firebaseUser || !firebaseUser.emailVerified) {
    return <LoginView />;
  }

  if (profile && profile.status === 'suspended') {
    return (
      <div className="relative min-h-screen flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white/92 backdrop-blur-md border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-red-50 border border-red-200 text-red-600 flex items-center justify-center">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-slate-900">
                Account Access Suspended
              </h1>
              <p className="text-xs text-slate-500">
                Role governance restriction active
              </p>
            </div>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            This account has been placed in suspended status by a system administrator.
            Please contact Student Affairs Administration for reinstatement.
          </p>
          <button
            type="button"
            onClick={signOut}
            disabled={signingOut}
            className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            {signingOut ? 'Signing Out...' : 'Security Sign Out'}
          </button>
        </div>
      </div>
    );
  }

  const canAccessRbac = isAdmin || hasPermission('users:read');
  const canCreateComplaint = hasPermission('complaints:create');

  const navItems: {
    id: NavTab;
    label: string;
    icon: typeof Activity;
    visible: boolean;
    count?: number;
  }[] = [
    {
      id: 'analytics',
      label: 'Real-Time Overview',
      icon: Activity,
      visible: true,
    },
    {
      id: 'complaints',
      label: 'Concern Records',
      icon: ClipboardList,
      visible: true,
    },
    {
      id: 'notifications',
      label: 'Notifications',
      icon: Bell,
      visible: true,
      count: unreadNotifications,
    },
    {
      id: 'audit',
      label: 'Audit Trail',
      icon: ShieldCheck,
      visible: true,
    },
    {
      id: 'rbac',
      label: 'Roles & Permissions',
      icon: Users,
      visible: canAccessRbac,
    },
  ];

  const handleNavSelect = (tab: NavTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  const handleQuickCreate = () => {
    setActiveTab('complaints');
    setOpenCreateConcern(true);
    setMobileMenuOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white/88 backdrop-blur-md border-r border-slate-200/80">
      {/* Brand Header */}
      <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
        <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap truncate">
          Student Affairs Portal
        </span>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-2 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
          aria-label="Close navigation menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Nav Links */}
      <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Primary Navigation">
        {navItems
          .filter((item) => item.visible)
          .map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavSelect(item.id)}
                className={`w-full min-h-[42px] px-3 py-2 rounded-lg text-sm font-medium flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                  active
                    ? 'bg-blue-50 text-blue-800'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span className="font-mono text-xs tabular-nums font-semibold text-blue-700 shrink-0">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
      </nav>

      {/* Account & Security Logout Footer */}
      <div className="p-4 border-t border-slate-200 space-y-3 shrink-0">
        <div className="space-y-0.5">
          <p className="text-xs font-semibold text-slate-900 truncate">
            {profile ? DEFAULT_ROLE_CATALOG[profile.role]?.label : 'Loading Role...'}
          </p>
          <p className="text-xs text-slate-500 truncate">
            {firebaseUser.email}
          </p>
          <p className="font-mono text-[11px] text-slate-400 truncate">
            {profile?.department || 'Verified Session'}
          </p>
        </div>

        <button
          type="button"
          onClick={signOut}
          disabled={signingOut}
          className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          {signingOut ? 'Signing Out...' : 'Security Sign Out'}
        </button>
      </div>
    </div>
  );

  return (
    <div className="relative min-h-screen flex">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen z-20">
        {sidebarContent}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] h-full z-10">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on Left, Single Primary CTA on Right */}
        <header className="sticky top-0 z-30 h-16 bg-white/88 backdrop-blur-md border-b border-slate-200/80 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden min-h-[40px] min-w-[40px] -ml-2 inline-flex items-center justify-center text-slate-600 hover:text-slate-900 rounded-lg cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap">
                Governance Workspace
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-display font-semibold text-slate-900 truncate">
                {TAB_TITLES[activeTab]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {canCreateComplaint && activeTab !== 'complaints' && (
              <button
                type="button"
                onClick={handleQuickCreate}
                className="min-h-[38px] inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FilePlus2 className="w-4 h-4" />
                <span className="hidden sm:inline">Submit Concern</span>
                <span className="sm:hidden">Submit</span>
              </button>
            )}
          </div>
        </header>

        {/* Responsive Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {activeTab === 'analytics' && (
            <AnalyticsDashboard onNavigate={(tab) => setActiveTab(tab)} />
          )}
          {activeTab === 'complaints' && (
            <ComplaintsModule
              initialOpenCreate={openCreateConcern}
              onCloseInitialCreate={() => setOpenCreateConcern(false)}
            />
          )}
          {activeTab === 'notifications' && <NotificationsView />}
          {activeTab === 'audit' && <AuditLogsView />}
          {activeTab === 'rbac' && <AdminRbacConsole />}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <SystemBackground />
      <div className="relative z-10">
        <AuthProvider>
          <WorkspaceShell />
        </AuthProvider>
      </div>
    </ErrorBoundary>
  );
}
