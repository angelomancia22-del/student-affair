/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bell,
  ClipboardList,
  FilePlus2,
  Menu,
  ShieldAlert,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AnalyticsDashboard } from './components/AnalyticsDashboard';
import { ComplaintsModule } from './components/ComplaintsModule';
import { NotificationsView } from './components/NotificationsView';
import { AdminRbacConsole } from './components/AdminRbacConsole';
import { AuditLogsView } from './components/AuditLogsView';
import { SystemBackground } from './components/SystemBackground';
import { apiFetch } from './lib/api';
import { DEFAULT_ROLE_CATALOG, NotificationRecord } from './types/rbac';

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
    profile,
    accounts,
    authReady,
    switchingRole,
    streamTick,
    switchRole,
    hasPermission,
    isAdmin,
  } = useAuth();
  const [activeTab, setActiveTab] = useState<NavTab>('analytics');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openCreateConcern, setOpenCreateConcern] = useState(false);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  const canAccessRbac = isAdmin || hasPermission('users:read');
  const canCreateComplaint = hasPermission('complaints:create');

  useEffect(() => {
    if (!canAccessRbac && activeTab === 'rbac') {
      setActiveTab('analytics');
    }
  }, [canAccessRbac, activeTab]);

  const loadUnreadCount = useCallback(async () => {
    if (!profile) return;
    try {
      const data = await apiFetch<{ notifications: NotificationRecord[] }>(
        '/api/notifications',
      );
      setUnreadNotifications(data.notifications.filter((n) => !n.isRead).length);
    } catch {
      // Handled gracefully
    }
  }, [profile]);

  useEffect(() => {
    if (!authReady || !profile) return;
    void loadUnreadCount();
  }, [authReady, profile, streamTick, loadUnreadCount]);

  if (!authReady || !profile) {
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

  if (profile.status === 'suspended') {
    const activeAccounts = accounts.filter((a) => a.status === 'active');
    return (
      <div className="relative min-h-screen flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white/92 backdrop-blur-md border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-red-50 border border-red-200 text-red-600 flex items-center justify-center">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-slate-900">
                Role Profile Suspended
              </h1>
              <p className="text-xs text-slate-500">
                Role governance restriction active for {profile.email}
              </p>
            </div>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            This account has been placed in suspended status by a system administrator.
            Switch to an active workspace role below to continue governance operations.
          </p>
          {activeAccounts.length > 0 && (
            <div className="space-y-1.5">
              <label
                htmlFor="suspended-role-switch"
                className="block text-xs font-medium text-slate-700"
              >
                Active Role View
              </label>
              <select
                id="suspended-role-switch"
                value={profile.uid}
                disabled={switchingRole}
                onChange={(e) => void switchRole(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-800"
              >
                <option value={profile.uid} disabled>
                  {DEFAULT_ROLE_CATALOG[profile.role]?.label || profile.role} (Suspended)
                </option>
                {activeAccounts.map((acct) => (
                  <option key={acct.uid} value={acct.uid}>
                    {DEFAULT_ROLE_CATALOG[acct.role]?.label || acct.role} · {acct.email}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>
    );
  }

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

      {/* Active Workspace Role Context Footer (No Login / Logout) */}
      <div className="p-4 border-t border-slate-200 space-y-3 shrink-0">
        <div className="space-y-0.5">
          <p className="text-xs font-semibold text-slate-900 truncate">
            {DEFAULT_ROLE_CATALOG[profile.role]?.label || profile.role}
          </p>
          <p className="text-xs text-slate-500 truncate">{profile.email}</p>
          <p className="font-mono text-[11px] text-slate-400 truncate">
            {profile.department}
          </p>
        </div>

        {accounts.length > 0 && (
          <div className="space-y-1">
            <label
              htmlFor="workspace-role-select"
              className="block text-[11px] font-medium text-slate-500"
            >
              Active Role View
            </label>
            <select
              id="workspace-role-select"
              value={profile.uid}
              disabled={switchingRole}
              onChange={(e) => void switchRole(e.target.value)}
              className="w-full min-h-[36px] px-2.5 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-blue-600 cursor-pointer"
            >
              {accounts.map((acct) => (
                <option key={acct.uid} value={acct.uid}>
                  {DEFAULT_ROLE_CATALOG[acct.role]?.label || acct.role}
                  {acct.status === 'suspended' ? ' (Suspended)' : ''}
                </option>
              ))}
            </select>
          </div>
        )}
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
