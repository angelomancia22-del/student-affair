import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Database,
  KeyRound,
  Shield,
  SlidersHorizontal,
  UserCog,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';
import { formatTimestamp } from '../lib/export';
import {
  ALL_PERMISSIONS,
  AccountStatus,
  DEFAULT_ROLE_CATALOG,
  PermissionKey,
  RoleDefinition,
  RoleId,
  UserProfile,
} from '../types/rbac';

const ROLE_ORDER: RoleId[] = [
  'student',
  'faculty_reviewer',
  'sas_officer',
  'auditor',
  'super_admin',
];

export function AdminRbacConsole() {
  const { profile, streamTick, refreshContext, hasPermission, isAdmin } = useAuth();
  const [activeSubTab, setActiveSubTab] = useState<'users' | 'matrix'>('users');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [roleDefs, setRoleDefs] = useState<Record<RoleId, PermissionKey[]>>({
    student: DEFAULT_ROLE_CATALOG.student.permissions,
    faculty_reviewer: DEFAULT_ROLE_CATALOG.faculty_reviewer.permissions,
    sas_officer: DEFAULT_ROLE_CATALOG.sas_officer.permissions,
    auditor: DEFAULT_ROLE_CATALOG.auditor.permissions,
    super_admin: DEFAULT_ROLE_CATALOG.super_admin.permissions,
  });
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [customPerms, setCustomPerms] = useState<PermissionKey[]>([]);
  const [customDept, setCustomDept] = useState('');
  const [savingUser, setSavingUser] = useState(false);
  const [savingRole, setSavingRole] = useState<RoleId | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [showAddAccount, setShowAddAccount] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<RoleId>('student');
  const [newDepartment, setNewDepartment] = useState('General Student Body');
  const [creatingAccount, setCreatingAccount] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const canManageRoles = isAdmin || hasPermission('users:manage_roles');
  const canManagePerms = isAdmin || hasPermission('users:manage_permissions');
  const canReadUsers = isAdmin || hasPermission('users:read');

  const loadRbacData = useCallback(async () => {
    if (!profile || !canReadUsers) {
      setLoadingUsers(false);
      return;
    }
    try {
      const [uRes, rRes] = await Promise.all([
        apiFetch<{ users: UserProfile[] }>('/api/admin/users'),
        apiFetch<{ roles: RoleDefinition[] }>('/api/admin/roles'),
      ]);
      setUsers(uRes.users);
      setRoleDefs((prev) => {
        const next = { ...prev };
        rRes.roles.forEach((r) => {
          if (r.id && Array.isArray(r.permissions)) {
            next[r.id] = r.permissions;
          }
        });
        return next;
      });
    } catch {
      // Handled gracefully
    } finally {
      setLoadingUsers(false);
    }
  }, [profile, canReadUsers]);

  useEffect(() => {
    void loadRbacData();
  }, [loadRbacData, streamTick]);

  const permissionGroups = useMemo(() => {
    const groups = new Map<string, typeof ALL_PERMISSIONS>();
    ALL_PERMISSIONS.forEach((perm) => {
      const list = groups.get(perm.group) || [];
      list.push(perm);
      groups.set(perm.group, list);
    });
    return Array.from(groups.entries());
  }, []);

  const handleRoleChange = async (target: UserProfile, nextRole: RoleId) => {
    if (!profile || !canManageRoles) return;
    if (target.uid === profile.uid) return;
    if (nextRole === 'super_admin' && !isAdmin) return;

    try {
      await apiFetch(`/api/admin/users/${target.uid}`, {
        method: 'PATCH',
        body: JSON.stringify({ role: nextRole }),
      });
      setStatusBanner(
        `Updated role for ${target.uid.slice(0, 8)} to ${DEFAULT_ROLE_CATALOG[nextRole].label}.`,
      );
      await loadRbacData();
    } catch (error) {
      setStatusBanner(
        error instanceof Error ? error.message : 'Unable to update role.',
      );
    }
  };

  const handleStatusToggle = async (target: UserProfile) => {
    if (!profile || !canManageRoles) return;
    if (target.uid === profile.uid) return;

    const nextStatus: AccountStatus = target.status === 'active' ? 'suspended' : 'active';
    try {
      await apiFetch(`/api/admin/users/${target.uid}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setStatusBanner(`Account ${target.uid.slice(0, 8)} marked ${nextStatus}.`);
      await loadRbacData();
    } catch (error) {
      setStatusBanner(
        error instanceof Error ? error.message : 'Unable to update status.',
      );
    }
  };

  const openPermissionEditor = (target: UserProfile) => {
    setEditingUser(target);
    setCustomPerms(target.permissions || []);
    setCustomDept(target.department || 'General Student Body');
  };

  const toggleUserPerm = (perm: PermissionKey) => {
    setCustomPerms((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm],
    );
  };

  const saveUserPermissions = async () => {
    if (!editingUser || !profile || !canManagePerms) return;
    setSavingUser(true);
    try {
      const cleanDept = customDept.trim().slice(0, 100) || editingUser.department;
      await apiFetch(`/api/admin/users/${editingUser.uid}`, {
        method: 'PATCH',
        body: JSON.stringify({
          permissions: customPerms,
          department: cleanDept,
        }),
      });
      setStatusBanner(`Saved custom data permissions for ${editingUser.uid.slice(0, 8)}.`);
      setEditingUser(null);
      await loadRbacData();
    } catch (error) {
      setStatusBanner(
        error instanceof Error ? error.message : 'Unable to save user permissions.',
      );
    } finally {
      setSavingUser(false);
    }
  };

  const toggleMatrixPermission = (roleId: RoleId, perm: PermissionKey) => {
    if (!isAdmin || roleId === 'super_admin') return;
    setRoleDefs((prev) => {
      const current = prev[roleId] || [];
      const next = current.includes(perm)
        ? current.filter((p) => p !== perm)
        : [...current, perm];
      return { ...prev, [roleId]: next };
    });
  };

  const saveRoleTemplate = async (roleId: RoleId) => {
    if (!isAdmin || !profile) return;
    setSavingRole(roleId);
    const catalog = DEFAULT_ROLE_CATALOG[roleId];
    const perms = roleDefs[roleId] || catalog.permissions;

    try {
      await apiFetch(`/api/admin/roles/${roleId}`, {
        method: 'PUT',
        body: JSON.stringify({ permissions: perms }),
      });
      setStatusBanner(`Saved ${catalog.label} template to database.`);
      await loadRbacData();
    } catch (error) {
      setStatusBanner(
        error instanceof Error ? error.message : 'Unable to save role template.',
      );
    } finally {
      setSavingRole(null);
    }
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageRoles || creatingAccount) return;
    setCreateError(null);
    setCreatingAccount(true);
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          email: newEmail.trim(),
          role: newRole,
          department: newDepartment.trim() || 'General Student Body',
        }),
      });
      setStatusBanner(
        `Provisioned account ${res.user.email} (${DEFAULT_ROLE_CATALOG[res.user.role].label}).`,
      );
      setNewEmail('');
      setNewRole('student');
      setNewDepartment('General Student Body');
      setShowAddAccount(false);
      await Promise.all([loadRbacData(), refreshContext()]);
    } catch (error) {
      setCreateError(
        error instanceof Error ? error.message : 'Unable to create account.',
      );
    } finally {
      setCreatingAccount(false);
    }
  };

  const handleSeedSampleDataset = async () => {
    if (!isAdmin || !profile || seeding) return;
    setSeeding(true);
    try {
      await apiFetch('/api/admin/seed', { method: 'POST' });
      setStatusBanner('Initialized baseline concern records for testing.');
      await loadRbacData();
    } catch (error) {
      setStatusBanner(
        error instanceof Error ? error.message : 'Unable to initialize sample records.',
      );
    } finally {
      setSeeding(false);
    }
  };

  if (!canReadUsers) {
    return (
      <div className="bg-white/90 backdrop-blur-md border border-slate-200/80 rounded-xl p-8 text-center space-y-2">
        <Shield className="w-6 h-6 text-slate-400 mx-auto" />
        <h3 className="font-display text-base font-semibold text-slate-900">
          Administrative Access Restricted
        </h3>
        <p className="text-sm text-slate-500 max-w-md mx-auto">
          Your current role does not include user directory or RBAC management permissions.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-xl font-bold text-slate-900">
            Role-Based Access Control &amp; Permissions
          </h2>
          <p className="text-sm text-slate-700">
            Manage user roles, enforce least-privilege data permissions, and audit every
            governance change.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {canManageRoles && (
            <button
              type="button"
              onClick={() => {
                setCreateError(null);
                setShowAddAccount(true);
              }}
              className="min-h-[38px] inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Add Account
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              onClick={handleSeedSampleDataset}
              disabled={seeding}
              className="min-h-[38px] inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white/90 border border-slate-200 hover:bg-white disabled:opacity-60 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Database className="w-3.5 h-3.5" />
              {seeding ? 'Initializing...' : 'Initialize Sample Records'}
            </button>
          )}

          {/* Segmented Sub-Tab Control */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveSubTab('users')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeSubTab === 'users'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              User Accounts ({users.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('matrix')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeSubTab === 'matrix'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Data Permissions Matrix
            </button>
          </div>
        </div>
      </div>

      {statusBanner && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs px-4 py-3 rounded-lg flex items-center justify-between gap-3">
          <span>{statusBanner}</span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
            aria-label="Dismiss message"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {activeSubTab === 'users' ? (
        <div className="bg-white/90 backdrop-blur-md border border-slate-200/80 rounded-xl overflow-hidden">
          {loadingUsers ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-12 bg-slate-100 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : users.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No registered accounts found.
            </div>
          ) : (
            <>
              {/* Desktop User Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                      <th className="py-3 px-4">Account</th>
                      <th className="py-3 px-4">Department</th>
                      <th className="py-3 px-4">Assigned Role</th>
                      <th className="py-3 px-4">Permissions</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Last Active</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {users.map((u) => {
                      const isSelf = u.uid === profile?.uid;
                      return (
                        <tr key={u.uid} className="hover:bg-slate-50">
                          <td className="py-3 px-4">
                            <p className="text-xs font-medium text-slate-900">{u.email}</p>
                            <p className="font-mono text-[11px] text-slate-400">
                              UID {u.uid.slice(0, 10)}
                              {isSelf ? ' · Current Session' : ''}
                            </p>
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600">
                            {u.department}
                          </td>
                          <td className="py-3 px-4">
                            {canManageRoles && !isSelf ? (
                              <select
                                value={u.role}
                                onChange={(e) =>
                                  handleRoleChange(u, e.target.value as RoleId)
                                }
                                aria-label={`Role for ${u.email}`}
                                className="min-h-[34px] px-2.5 py-1 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-800"
                              >
                                {ROLE_ORDER.map((r) => (
                                  <option
                                    key={r}
                                    value={r}
                                    disabled={r === 'super_admin' && !isAdmin}
                                  >
                                    {DEFAULT_ROLE_CATALOG[r].label}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="text-xs font-medium text-slate-800">
                                {DEFAULT_ROLE_CATALOG[u.role]?.label || u.role}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-600">
                            {u.permissions?.length || 0} keys
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`text-xs font-medium ${
                                u.status === 'active'
                                  ? 'text-emerald-700'
                                  : 'text-red-700'
                              }`}
                            >
                              {u.status === 'active' ? 'Active' : 'Suspended'}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                            {formatTimestamp(u.lastActiveAt)}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                            {canManagePerms && (
                              <button
                                type="button"
                                onClick={() => openPermissionEditor(u)}
                                className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                              >
                                <SlidersHorizontal className="w-3.5 h-3.5" />
                                Permissions
                              </button>
                            )}
                            {canManageRoles && !isSelf && (
                              <button
                                type="button"
                                onClick={() => handleStatusToggle(u)}
                                className={`min-h-[32px] px-2.5 py-1 text-xs font-medium rounded-lg border cursor-pointer ${
                                  u.status === 'active'
                                    ? 'text-red-700 border-red-200 hover:bg-red-50'
                                    : 'text-emerald-700 border-emerald-200 hover:bg-emerald-50'
                                }`}
                              >
                                {u.status === 'active' ? 'Suspend' : 'Reactivate'}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile User Cards */}
              <div className="md:hidden divide-y divide-slate-200">
                {users.map((u) => {
                  const isSelf = u.uid === profile?.uid;
                  return (
                    <div key={u.uid} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-medium text-slate-900 break-all">
                            {u.email}
                          </p>
                          <p className="font-mono text-[11px] text-slate-400">
                            UID {u.uid.slice(0, 10)} · {u.department}
                          </p>
                        </div>
                        <span
                          className={`text-xs font-medium shrink-0 ${
                            u.status === 'active' ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {u.status === 'active' ? 'Active' : 'Suspended'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {canManageRoles && !isSelf ? (
                          <select
                            value={u.role}
                            onChange={(e) => handleRoleChange(u, e.target.value as RoleId)}
                            className="min-h-[38px] flex-1 px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-lg bg-white"
                          >
                            {ROLE_ORDER.map((r) => (
                              <option
                                key={r}
                                value={r}
                                disabled={r === 'super_admin' && !isAdmin}
                              >
                                {DEFAULT_ROLE_CATALOG[r].label}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-xs font-medium text-slate-700">
                            {DEFAULT_ROLE_CATALOG[u.role]?.label || u.role}
                          </span>
                        )}

                        {canManagePerms && (
                          <button
                            type="button"
                            onClick={() => openPermissionEditor(u)}
                            className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer"
                          >
                            Permissions ({u.permissions?.length || 0})
                          </button>
                        )}

                        {canManageRoles && !isSelf && (
                          <button
                            type="button"
                            onClick={() => handleStatusToggle(u)}
                            className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-red-700 border border-red-200 rounded-lg cursor-pointer"
                          >
                            {u.status === 'active' ? 'Suspend' : 'Activate'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      ) : (
        /* Role Templates & Data Permissions Matrix */
        <div className="bg-white/90 backdrop-blur-md border border-slate-200/80 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Role Data Permission Matrix
              </h3>
              <p className="text-xs text-slate-500">
                Configure baseline permissions assigned when promoting or onboarding users
                into each role.
              </p>
            </div>
            {!isAdmin && (
              <span className="text-xs text-slate-500">
                Read-only view (Administrator required to edit templates)
              </span>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[720px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4 w-64">Permission Scope</th>
                  {ROLE_ORDER.map((r) => (
                    <th key={r} className="py-3 px-3 text-center">
                      <div className="space-y-1">
                        <span className="block text-slate-800 font-semibold">
                          {DEFAULT_ROLE_CATALOG[r].label}
                        </span>
                        {isAdmin && r !== 'super_admin' && (
                          <button
                            type="button"
                            disabled={savingRole === r}
                            onClick={() => saveRoleTemplate(r)}
                            className="px-2 py-0.5 text-[11px] font-medium text-blue-700 hover:underline cursor-pointer"
                          >
                            {savingRole === r ? 'Saving...' : 'Save Template'}
                          </button>
                        )}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {permissionGroups.map(([groupName, perms]) => (
                  <React.Fragment key={groupName}>
                    <tr className="bg-slate-50/70">
                      <td
                        colSpan={6}
                        className="py-2 px-4 font-display font-semibold text-slate-700"
                      >
                        {groupName}
                      </td>
                    </tr>
                    {perms.map((perm) => (
                      <tr key={perm.key} className="hover:bg-slate-50">
                        <td className="py-3 px-4">
                          <p className="font-medium text-slate-900">{perm.label}</p>
                          <p className="font-mono text-[11px] text-slate-400">
                            {perm.key}
                          </p>
                        </td>
                        {ROLE_ORDER.map((roleId) => {
                          const enabled =
                            roleId === 'super_admin' ||
                            (roleDefs[roleId] || []).includes(perm.key);
                          return (
                            <td key={`${roleId}-${perm.key}`} className="py-3 px-3 text-center">
                              <button
                                type="button"
                                disabled={!isAdmin || roleId === 'super_admin'}
                                onClick={() => toggleMatrixPermission(roleId, perm.key)}
                                aria-label={`${DEFAULT_ROLE_CATALOG[roleId].label}: ${perm.label}`}
                                className={`w-7 h-7 rounded-md inline-flex items-center justify-center border transition-colors ${
                                  enabled
                                    ? 'bg-blue-700 border-blue-700 text-white'
                                    : 'bg-white border-slate-200 text-transparent hover:border-slate-300'
                                } ${
                                  !isAdmin || roleId === 'super_admin'
                                    ? 'opacity-70 cursor-not-allowed'
                                    : 'cursor-pointer'
                                }`}
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* User Custom Permissions Drawer Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white/95 backdrop-blur-md border border-slate-200 rounded-xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <UserCog className="w-4 h-4 text-blue-700" />
                  <span>{DEFAULT_ROLE_CATALOG[editingUser.role]?.label}</span>
                </div>
                <h3 className="font-display text-lg font-bold text-slate-900 break-all">
                  {editingUser.email}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-2 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                aria-label="Close permission editor"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700">
                Department / Unit Assignment
              </label>
              <input
                type="text"
                maxLength={100}
                value={customDept}
                onChange={(e) => setCustomDept(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-slate-700">
                  Effective Granular Permissions ({customPerms.length} enabled)
                </p>
                <KeyRound className="w-3.5 h-3.5 text-slate-400" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {ALL_PERMISSIONS.map((perm) => {
                  const checked = customPerms.includes(perm.key);
                  return (
                    <label
                      key={perm.key}
                      className={`p-3 rounded-lg border text-xs flex items-start gap-2.5 cursor-pointer transition-colors ${
                        checked
                          ? 'bg-blue-50/50 border-blue-200'
                          : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleUserPerm(perm.key)}
                        className="mt-0.5 rounded border-slate-300 text-blue-700"
                      />
                      <span>
                        <strong className="block text-slate-900 font-medium">
                          {perm.label}
                        </strong>
                        <span className="font-mono text-[10px] text-slate-400">
                          {perm.key}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="min-h-[40px] px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingUser}
                onClick={saveUserPermissions}
                className="min-h-[40px] px-5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                {savingUser ? 'Saving...' : 'Save Permissions'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Provision New Role Account Modal */}
      {showAddAccount && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateAccount}
            className="bg-white/95 backdrop-blur-md border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-4 border-b border-slate-200 pb-3">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Add Role Account
                </h3>
                <p className="text-xs text-slate-500">
                  Assign an institutional identifier, role template, and unit.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddAccount(false)}
                className="p-2 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                aria-label="Close add account dialog"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {createError && (
              <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
                {createError}
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="new-account-email"
                className="block text-xs font-medium text-slate-700"
              >
                Institutional Email
              </label>
              <input
                id="new-account-email"
                type="email"
                required
                maxLength={254}
                placeholder="role-unit@campus.edu"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="new-account-role"
                className="block text-xs font-medium text-slate-700"
              >
                Assigned Role
              </label>
              <select
                id="new-account-role"
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as RoleId)}
                className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {ROLE_ORDER.map((r) => (
                  <option
                    key={r}
                    value={r}
                    disabled={r === 'super_admin' && !isAdmin}
                  >
                    {DEFAULT_ROLE_CATALOG[r].label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="new-account-dept"
                className="block text-xs font-medium text-slate-700"
              >
                Department / Unit
              </label>
              <input
                id="new-account-dept"
                type="text"
                required
                maxLength={100}
                value={newDepartment}
                onChange={(e) => setNewDepartment(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setShowAddAccount(false)}
                className="min-h-[40px] px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creatingAccount}
                className="min-h-[40px] px-5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                {creatingAccount ? 'Adding...' : 'Create Account'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
