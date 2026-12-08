import { Timestamp } from 'firebase/firestore';

export type RoleId =
  | 'student'
  | 'faculty_reviewer'
  | 'sas_officer'
  | 'auditor'
  | 'super_admin';

export type PermissionKey =
  | 'complaints:create'
  | 'complaints:read_own'
  | 'complaints:read_all'
  | 'complaints:update_status'
  | 'complaints:assign'
  | 'complaints:delete'
  | 'users:read'
  | 'users:manage_roles'
  | 'users:manage_permissions'
  | 'audit_logs:read'
  | 'audit_logs:export'
  | 'reports:generate'
  | 'analytics:view'
  | 'notifications:send';

export type AccountStatus = 'active' | 'suspended';

export type ComplaintCategory =
  | 'Academic Activities'
  | 'School Facilities'
  | 'Student Services'
  | 'Administrative Processes'
  | 'Other Campus Matters';

export type ComplaintPriority = 'Low' | 'Medium' | 'High' | 'Urgent';

export type ComplaintStatus =
  | 'Submitted'
  | 'Under Review'
  | 'Investigating'
  | 'Action Taken'
  | 'Resolved'
  | 'Closed';

export type AuditActionType =
  | 'AUTH_LOGIN'
  | 'AUTH_LOGOUT'
  | 'COMPLAINT_CREATED'
  | 'COMPLAINT_UPDATED'
  | 'COMPLAINT_STATUS_CHANGED'
  | 'COMPLAINT_DELETED'
  | 'ROLE_ASSIGNED'
  | 'PERMISSION_UPDATED'
  | 'USER_STATUS_CHANGED'
  | 'REPORT_EXPORTED'
  | 'NOTIFICATION_READ'
  | 'SESSION_HEARTBEAT';

export type AuditResourceType =
  | 'auth'
  | 'user'
  | 'role'
  | 'complaint'
  | 'report'
  | 'notification'
  | 'session';

export type AuditSeverity = 'info' | 'warning' | 'critical';

export interface UserProfile {
  uid: string;
  email: string;
  role: RoleId;
  permissions: PermissionKey[];
  status: AccountStatus;
  department: string;
  lastLoginAt?: Timestamp | null;
  lastActiveAt?: Timestamp | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface RoleDefinition {
  id: RoleId;
  label: string;
  description: string;
  permissions: PermissionKey[];
  updatedBy: string;
  updatedAt: Timestamp;
}

export interface ComplaintRecord {
  id: string;
  referenceCode: string;
  authorUid: string;
  authorEmailMasked: string;
  title: string;
  description: string;
  category: ComplaintCategory;
  priority: ComplaintPriority;
  status: ComplaintStatus;
  isConfidential: boolean;
  assignedOffice: string;
  assignedToUid?: string;
  resolutionNote?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface AuditLogRecord {
  id: string;
  actorUid: string;
  actorRole: RoleId;
  actionType: AuditActionType;
  resourceType: AuditResourceType;
  resourceId: string;
  summary: string;
  previousState?: string;
  newState?: string;
  severity: AuditSeverity;
  userAgent?: string;
  timestamp: Timestamp;
}

export interface NotificationRecord {
  id: string;
  recipientUid: string;
  complaintId: string;
  referenceCode: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: Timestamp;
  readAt?: Timestamp | null;
}

export interface UserSessionRecord {
  id: string;
  uid: string;
  role: RoleId;
  status: 'online' | 'logged_out';
  deviceSummary: string;
  loginAt: Timestamp;
  lastActivityAt: Timestamp;
  logoutAt?: Timestamp | null;
}

export const ALL_PERMISSIONS: {
  key: PermissionKey;
  label: string;
  group: 'Concerns & Records' | 'Users & Access Control' | 'Audit & Compliance' | 'Analytics & Alerts';
  description: string;
}[] = [
  {
    key: 'complaints:create',
    label: 'Submit Concerns',
    group: 'Concerns & Records',
    description: 'Create new student concern and complaint submissions.',
  },
  {
    key: 'complaints:read_own',
    label: 'Track Own Concerns',
    group: 'Concerns & Records',
    description: 'View status and updates for self-submitted records.',
  },
  {
    key: 'complaints:read_all',
    label: 'Read All Concerns',
    group: 'Concerns & Records',
    description: 'Inspect campus-wide concern records across departments.',
  },
  {
    key: 'complaints:update_status',
    label: 'Update Case Status',
    group: 'Concerns & Records',
    description: 'Transition complaint workflow states and record resolutions.',
  },
  {
    key: 'complaints:assign',
    label: 'Assign Responsible Office',
    group: 'Concerns & Records',
    description: 'Route concerns to academic or administrative offices.',
  },
  {
    key: 'complaints:delete',
    label: 'Delete Records',
    group: 'Concerns & Records',
    description: 'Permanently remove invalid or duplicate complaint entries.',
  },
  {
    key: 'users:read',
    label: 'View User Directory',
    group: 'Users & Access Control',
    description: 'Inspect account roles, departments, and status.',
  },
  {
    key: 'users:manage_roles',
    label: 'Assign User Roles',
    group: 'Users & Access Control',
    description: 'Promote, demote, or suspend user accounts.',
  },
  {
    key: 'users:manage_permissions',
    label: 'Edit Data Permissions',
    group: 'Users & Access Control',
    description: 'Customize granular permission matrices for roles and users.',
  },
  {
    key: 'audit_logs:read',
    label: 'Inspect Audit Trail',
    group: 'Audit & Compliance',
    description: 'View immutable chronological system action logs.',
  },
  {
    key: 'audit_logs:export',
    label: 'Export Compliance Logs',
    group: 'Audit & Compliance',
    description: 'Download CSV and JSON audit trail packages.',
  },
  {
    key: 'reports:generate',
    label: 'Generate Case Reports',
    group: 'Audit & Compliance',
    description: 'Export operational summaries and category reports.',
  },
  {
    key: 'analytics:view',
    label: 'Real-Time Analytics',
    group: 'Analytics & Alerts',
    description: 'Monitor live activity trends and active user sessions.',
  },
  {
    key: 'notifications:send',
    label: 'Send Case Notifications',
    group: 'Analytics & Alerts',
    description: 'Deliver status-change alerts to complainants.',
  },
];

export const DEFAULT_ROLE_CATALOG: Record<
  RoleId,
  { label: string; description: string; permissions: PermissionKey[] }
> = {
  student: {
    label: 'Student Complainant',
    description: 'Submits concerns, monitors case progress, and receives status notifications.',
    permissions: ['complaints:create', 'complaints:read_own', 'notifications:send'],
  },
  faculty_reviewer: {
    label: 'Faculty Reviewer',
    description: 'Reviews academic concerns and updates resolution progress for assigned cases.',
    permissions: [
      'complaints:create',
      'complaints:read_own',
      'complaints:read_all',
      'complaints:update_status',
      'notifications:send',
      'analytics:view',
    ],
  },
  sas_officer: {
    label: 'Student Affairs Officer',
    description: 'Categorizes, routes, investigates, and resolves campus-wide concerns.',
    permissions: [
      'complaints:create',
      'complaints:read_own',
      'complaints:read_all',
      'complaints:update_status',
      'complaints:assign',
      'reports:generate',
      'analytics:view',
      'notifications:send',
    ],
  },
  auditor: {
    label: 'Compliance Auditor',
    description: 'Read-only oversight over audit trails, active sessions, and institutional metrics.',
    permissions: [
      'complaints:read_all',
      'users:read',
      'audit_logs:read',
      'audit_logs:export',
      'reports:generate',
      'analytics:view',
    ],
  },
  super_admin: {
    label: 'System Administrator',
    description: 'Full governance authority across RBAC roles, permissions, records, and compliance.',
    permissions: ALL_PERMISSIONS.map((p) => p.key),
  },
};

export const COMPLAINT_CATEGORIES: ComplaintCategory[] = [
  'Academic Activities',
  'School Facilities',
  'Student Services',
  'Administrative Processes',
  'Other Campus Matters',
];

export const COMPLAINT_PRIORITIES: ComplaintPriority[] = [
  'Low',
  'Medium',
  'High',
  'Urgent',
];

export const COMPLAINT_STATUSES: ComplaintStatus[] = [
  'Submitted',
  'Under Review',
  'Investigating',
  'Action Taken',
  'Resolved',
  'Closed',
];

export const ASSIGNABLE_OFFICES: string[] = [
  'Student Affairs & Services Office',
  'Academic Affairs Division',
  'Campus Facilities & Maintenance',
  'Registrar & Records Office',
  'Guidance & Counseling Unit',
  'Administrative & Finance Office',
];

export const BOOTSTRAPPED_ADMIN_EMAIL = 'angelomancia22@gmail.com';
