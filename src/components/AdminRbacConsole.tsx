import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  Check,
  Database,
  KeyRound,
  Shield,
  SlidersHorizontal,
  UserCog,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { generateSafeId, recordAuditLog } from '../lib/audit';
import { formatTimestamp } from '../lib/export';
import {
  ALL_PERMISSIONS,
  AccountStatus,
  ASSIGNABLE_OFFICES,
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
  const { firebaseUser, profile, hasPermission, isAdmin } = useAuth();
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

  const canManageRoles = isAdmin || hasPermission('users:manage_roles');
  const canManagePerms = isAdmin || hasPermission('users:manage_permissions');
  const canReadUsers = isAdmin || hasPermission('users:read');

  useEffect(() => {
    if (!firebaseUser?.uid || !profile || !canReadUsers) {
      setLoadingUsers(false);
      return;
    }

    const uQuery = query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(100));
    const unsubUsers = onSnapshot(
      uQuery,
      (snap) => {
        setUsers(snap.docs.map((d) => d.data() as UserProfile));
        setLoadingUsers(false);
      },
      (err) => {
        setLoadingUsers(false);
        handleFirestoreError(err, OperationType.LIST, 'users');
      },
    );

    const rQuery = query(collection(db, 'roles'), limit(10));
    const unsubRoles = onSnapshot(
      rQuery,
      (snap) => {
        if (!snap.empty) {
          setRoleDefs((prev) => {
            const next = { ...prev };
            snap.docs.forEach((d) => {
              const data = d.data() as RoleDefinition;
              if (data.id && Array.isArray(data.permissions)) {
                next[data.id] = data.permissions;
              }
            });
            return next;
          });
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'roles');
      },
    );

    return () => {
      unsubUsers();
      unsubRoles();
    };
  }, [firebaseUser?.uid, profile, canReadUsers]);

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
    if (target.uid === firebaseUser?.uid) return;
    if (nextRole === 'super_admin' && !isAdmin) return;

    const nextPerms = roleDefs[nextRole] || DEFAULT_ROLE_CATALOG[nextRole].permissions;
    const prevRole = target.role;

    try {
      await updateDoc(doc(db, 'users', target.uid), {
        role: nextRole,
        permissions: nextPerms,
        updatedAt: serverTimestamp(),
      });

      await recordAuditLog({
        actorRole: profile.role,
        actionType: 'ROLE_ASSIGNED',
        resourceType: 'user',
        resourceId: target.uid,
        summary: `Assigned role ${DEFAULT_ROLE_CATALOG[nextRole].label} to account ${target.uid.slice(0, 8)}`,
        previousState: `role=${prevRole}`,
        newState: `role=${nextRole}; perms=${nextPerms.length}`,
        severity: nextRole === 'super_admin' ? 'critical' : 'warning',
      });

      setStatusBanner(
        `Updated role for ${target.uid.slice(0, 8)} to ${DEFAULT_ROLE_CATALOG[nextRole].label}.`,
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${target.uid}`);
    }
  };

  const handleStatusToggle = async (target: UserProfile) => {
    if (!profile || !canManageRoles) return;
    if (target.uid === firebaseUser?.uid) return;

    const nextStatus: AccountStatus = target.status === 'active' ? 'suspended' : 'active';
    try {
      await updateDoc(doc(db, 'users', target.uid), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });

      await recordAuditLog({
        actorRole: profile.role,
        actionType: 'USER_STATUS_CHANGED',
        resourceType: 'user',
        resourceId: target.uid,
        summary: `Changed account status for ${target.uid.slice(0, 8)} to ${nextStatus}`,
        previousState: `status=${target.status}`,
        newState: `status=${nextStatus}`,
        severity: nextStatus === 'suspended' ? 'critical' : 'warning',
      });

      setStatusBanner(`Account ${target.uid.slice(0, 8)} marked ${nextStatus}.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${target.uid}`);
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
      await updateDoc(doc(db, 'users', editingUser.uid), {
        permissions: customPerms,
        department: cleanDept,
        updatedAt: serverTimestamp(),
      });

      await recordAuditLog({
        actorRole: profile.role,
        actionType: 'PERMISSION_UPDATED',
        resourceType: 'user',
        resourceId: editingUser.uid,
        summary: `Updated granular permissions (${customPerms.length} keys) for account ${editingUser.uid.slice(0, 8)}`,
        previousState: `perms=${editingUser.permissions.length}`,
        newState: `perms=${customPerms.length}; dept=${cleanDept}`,
        severity: 'warning',
      });

      setStatusBanner(`Saved custom data permissions for ${editingUser.uid.slice(0, 8)}.`);
      setEditingUser(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${editingUser.uid}`);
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
    if (!isAdmin || !firebaseUser?.uid || !profile) return;
    setSavingRole(roleId);
    const catalog = DEFAULT_ROLE_CATALOG[roleId];
    const perms = roleDefs[roleId] || catalog.permissions;

    try {
      await setDoc(doc(db, 'roles', roleId), {
        id: roleId,
        label: catalog.label,
        description: catalog.description,
        permissions: perms,
        updatedBy: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      });

      await recordAuditLog({
        actorRole: profile.role,
        actionType: 'PERMISSION_UPDATED',
        resourceType: 'role',
        resourceId: roleId,
        summary: `Saved ${catalog.label} permission template (${perms.length} permissions)`,
        newState: `role=${roleId}; count=${perms.length}`,
        severity: 'warning',
      });

      setStatusBanner(`Saved ${catalog.label} template to database.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `roles/${roleId}`);
    } finally {
      setSavingRole(null);
    }
  };

  const handleSeedSampleDataset = async () => {
    if (!isAdmin || !firebaseUser?.uid || !profile || seeding) return;
    setSeeding(true);
    try {
      const samples = [
        {
          title: 'Laboratory Equipment Calibration & Projector Malfunction in Room 304',
          description:
            'Two laboratory workstations and the main overhead projector have been intermittently shutting down during afternoon instruction blocks.',
          category: 'School Facilities',
          priority: 'High',
          status: 'Investigating',
          assignedOffice: ASSIGNABLE_OFFICES[2],
          isConfidential: false,
          resolutionNote: 'Facilities technician assigned for electrical load inspection.',
        },
        {
          title: 'Delayed Transcript Release & Clearance Verification Queue',
          description:
            'Online clearance verification has remained in pending state for five business days despite completed department sign-offs.',
          category: 'Student Services',
          priority: 'Medium',
          status: 'Under Review',
          assignedOffice: ASSIGNABLE_OFFICES[3],
          isConfidential: false,
          resolutionNote: '',
        },
        {
          title: 'Course Syllabus Alignment & Assessment Rubric Inquiry',
          description:
            'Requesting review of midterm laboratory weightings compared with the published departmental syllabus.',
          category: 'Academic Activities',
          priority: 'Medium',
          status: 'Action Taken',
          assignedOffice: ASSIGNABLE_OFFICES[1],
          isConfidential: true,
          resolutionNote: 'Academic chair issued clarified grading breakdown to section.',
        },
        {
          title: 'Scholarship Stipend Disbursement Schedule Clarification',
          description:
            'Students under the institutional grant program have not received updated release dates for the current term.',
          category: 'Administrative Processes',
          priority: 'Urgent',
          status: 'Submitted',
          assignedOffice: ASSIGNABLE_OFFICES[5],
          isConfidential: false,
          resolutionNote: '',
        },
        {
          title: 'Extended Library Quiet Study Zone Hours During Examination Week',
          description:
            'Request to extend evening study hall accessibility and reserve power outlets during final assessments.',
          category: 'Other Campus Matters',
          priority: 'Low',
          status: 'Resolved',
          assignedOffice: ASSIGNABLE_OFFICES[0],
          isConfidential: false,
          resolutionNote: 'Approved extended study hours from 07:00 to 21:00 during finals.',
        },
      ] as const;

      for (let i = 0; i < samples.length; i++) {
        const s = samples[i];
        const id = generateSafeId(`cmp_seed_${i}`);
        const refCode = `SAS-2026-${3100 + i}`;
        await setDoc(doc(db, 'complaints', id), {
          id,
          referenceCode: refCode,
          authorUid: firebaseUser.uid,
          authorEmailMasked: `st***@campus.edu`,
          title: s.title,
          description: s.description,
          category: s.category,
          priority: s.priority,
          status: s.status,
          isConfidential: s.isConfidential,
          assignedOffice: s.assignedOffice,
          ...(s.resolutionNote ? { resolutionNote: s.resolutionNote } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      for (const r of ROLE_ORDER) {
        await setDoc(doc(db, 'roles', r), {
          id: r,
          label: DEFAULT_ROLE_CATALOG[r].label,
          description: DEFAULT_ROLE_CATALOG[r].description,
          permissions: roleDefs[r] || DEFAULT_ROLE_CATALOG[r].permissions,
          updatedBy: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
      }

      await recordAuditLog({
        actorRole: profile.role,
        actionType: 'COMPLAINT_CREATED',
        resourceType: 'complaint',
        resourceId: 'sample_dataset_batch',
        summary: 'Initialized 5 baseline concern records and 5 RBAC role templates',
        severity: 'info',
      });

      setStatusBanner('Initialized baseline concern records and RBAC role templates.');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'complaints/seed');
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
          <p className="text-sm text-slate-600">
            Manage user roles, enforce least-privilege data permissions, and audit every
            governance change.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {isAdmin && (
            <button
              type="button"
              onClick={handleSeedSampleDataset}
              disabled={seeding}
              className="min-h-[38px] inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-60 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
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
                      <th className="py-3 px-4">Last Login</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {users.map((u) => {
                      const isSelf = u.uid === firebaseUser?.uid;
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
                            {formatTimestamp(u.lastLoginAt)}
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
                  const isSelf = u.uid === firebaseUser?.uid;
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
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-6 space-y-5">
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
    </div>
  );
}
