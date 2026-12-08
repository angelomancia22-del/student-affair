import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type RoleId =
  | 'student'
  | 'faculty_reviewer'
  | 'sas_officer'
  | 'auditor'
  | 'super_admin';

type PermissionKey =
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

const VALID_ROLES: RoleId[] = [
  'student',
  'faculty_reviewer',
  'sas_officer',
  'auditor',
  'super_admin',
];

const VALID_PERMISSIONS: PermissionKey[] = [
  'complaints:create',
  'complaints:read_own',
  'complaints:read_all',
  'complaints:update_status',
  'complaints:assign',
  'complaints:delete',
  'users:read',
  'users:manage_roles',
  'users:manage_permissions',
  'audit_logs:read',
  'audit_logs:export',
  'reports:generate',
  'analytics:view',
  'notifications:send',
];

const VALID_CATEGORIES = [
  'Academic Activities',
  'School Facilities',
  'Student Services',
  'Administrative Processes',
  'Other Campus Matters',
] as const;

const VALID_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'] as const;
const VALID_STATUSES = [
  'Submitted',
  'Under Review',
  'Investigating',
  'Action Taken',
  'Resolved',
  'Closed',
] as const;

const DEFAULT_ROLES: Record<
  RoleId,
  { label: string; description: string; permissions: PermissionKey[] }
> = {
  student: {
    label: 'Student Complainant',
    description:
      'Submits concerns, monitors case progress, and receives status notifications.',
    permissions: ['complaints:create', 'complaints:read_own', 'notifications:send'],
  },
  faculty_reviewer: {
    label: 'Faculty Reviewer',
    description:
      'Reviews academic concerns and updates resolution progress for assigned cases.',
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
    description:
      'Categorizes, routes, investigates, and resolves campus-wide concerns.',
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
    description:
      'Read-only oversight over audit trails, active sessions, and institutional metrics.',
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
    description:
      'Full governance authority across RBAC roles, permissions, records, and compliance.',
    permissions: [...VALID_PERMISSIONS],
  },
};

// ---------------------------------------------------------------------------
// Persistent SQLite Database Initialization
// ---------------------------------------------------------------------------
const dataDir = path.resolve(__dirname, 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}
const db = new DatabaseSync(path.join(dataDir, 'portal.db'));
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS roles (
    id TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    description TEXT NOT NULL,
    permissions_json TEXT NOT NULL,
    updated_by TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS users (
    uid TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL REFERENCES roles(id),
    permissions_json TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    department TEXT NOT NULL,
    last_login_at TEXT,
    last_active_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    uid TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
    role TEXT NOT NULL,
    status TEXT NOT NULL,
    device_summary TEXT NOT NULL,
    login_at TEXT NOT NULL,
    last_activity_at TEXT NOT NULL,
    logout_at TEXT
  );

  CREATE TABLE IF NOT EXISTS complaints (
    id TEXT PRIMARY KEY,
    reference_code TEXT UNIQUE NOT NULL,
    author_uid TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
    author_email_masked TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL,
    priority TEXT NOT NULL,
    status TEXT NOT NULL,
    is_confidential INTEGER NOT NULL DEFAULT 0,
    assigned_office TEXT NOT NULL,
    assigned_to_uid TEXT,
    resolution_note TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    actor_uid TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    action_type TEXT NOT NULL,
    resource_type TEXT NOT NULL,
    resource_id TEXT NOT NULL,
    summary TEXT NOT NULL,
    previous_state TEXT,
    new_state TEXT,
    severity TEXT NOT NULL,
    user_agent TEXT,
    timestamp TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    recipient_uid TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
    complaint_id TEXT NOT NULL,
    reference_code TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    read_at TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_complaints_author ON complaints(author_uid, created_at);
  CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON audit_logs(timestamp);
  CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_logs(actor_uid, timestamp);
  CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON notifications(recipient_uid, created_at);
  CREATE INDEX IF NOT EXISTS idx_sessions_uid ON sessions(uid, last_activity_at);
`);

const nowIso = () => new Date().toISOString();

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
}

function maskEmail(email: string): string {
  const trimmed = email.trim();
  const atIdx = trimmed.indexOf('@');
  if (atIdx <= 1) return 'account@portal.edu';
  return `${trimmed.slice(0, 2)}***@${trimmed.slice(atIdx + 1)}`.slice(0, 120);
}

function getDeviceSummary(uaHeader: string | undefined): string {
  const ua = uaHeader || '';
  let browser = 'Browser';
  if (ua.includes('Edg/')) browser = 'Edge';
  else if (ua.includes('Chrome/')) browser = 'Chrome';
  else if (ua.includes('Firefox/')) browser = 'Firefox';
  else if (ua.includes('Safari/')) browser = 'Safari';

  let os = 'Desktop';
  if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Mac OS/i.test(ua)) os = 'macOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return `${browser} · ${os}`;
}

// Seed default RBAC role templates and workspace role accounts (no personal names)
const insertRoleStmt = db.prepare(`
  INSERT OR IGNORE INTO roles (id, label, description, permissions_json, updated_by, updated_at)
  VALUES (?, ?, ?, ?, ?, ?)
`);
for (const roleId of VALID_ROLES) {
  const def = DEFAULT_ROLES[roleId];
  insertRoleStmt.run(
    roleId,
    def.label,
    def.description,
    JSON.stringify(def.permissions),
    'system',
    nowIso(),
  );
}

const seedWorkspaceAccounts: {
  uid: string;
  email: string;
  role: RoleId;
  department: string;
}[] = [
  {
    uid: 'acct_sys_admin',
    email: 'admin@campus.edu',
    role: 'super_admin',
    department: 'System Governance',
  },
  {
    uid: 'acct_sas_officer',
    email: 'sas-officer@campus.edu',
    role: 'sas_officer',
    department: 'Student Affairs & Services Office',
  },
  {
    uid: 'acct_faculty_rev',
    email: 'faculty-reviewer@campus.edu',
    role: 'faculty_reviewer',
    department: 'Academic Affairs Division',
  },
  {
    uid: 'acct_auditor',
    email: 'compliance-auditor@campus.edu',
    role: 'auditor',
    department: 'Quality & Compliance Unit',
  },
  {
    uid: 'acct_student_01',
    email: 'student-01@campus.edu',
    role: 'student',
    department: 'General Student Body',
  },
];

const hasAnyUser = db.prepare('SELECT uid FROM users LIMIT 1').get();
if (!hasAnyUser) {
  const ts = nowIso();
  const insertUserStmt = db.prepare(`
    INSERT OR IGNORE INTO users (
      uid, email, password_hash, role, permissions_json, status, department,
      last_login_at, last_active_at, created_at, updated_at
    ) VALUES (?, ?, '', ?, ?, 'active', ?, ?, ?, ?, ?)
  `);
  const insertSessionStmt = db.prepare(`
    INSERT OR IGNORE INTO sessions (
      id, uid, role, status, device_summary, login_at, last_activity_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  for (const acct of seedWorkspaceAccounts) {
    insertUserStmt.run(
      acct.uid,
      acct.email,
      acct.role,
      JSON.stringify(DEFAULT_ROLES[acct.role].permissions),
      acct.department,
      ts,
      ts,
      ts,
      ts,
    );
    insertSessionStmt.run(
      `ses_${acct.uid}`,
      acct.uid,
      acct.role,
      acct.uid === 'acct_sys_admin' || acct.uid === 'acct_sas_officer' ? 'online' : 'idle',
      'Workspace Console',
      ts,
      ts,
    );
  }
}

// ---------------------------------------------------------------------------
// SSE Real-Time Event Broadcast
// ---------------------------------------------------------------------------
type SseClient = {
  id: string;
  res: Response;
};
const sseClients = new Map<string, SseClient>();

function broadcastEvent(topic: string) {
  const payload = `event: update\ndata: ${JSON.stringify({ topic, ts: Date.now() })}\n\n`;
  for (const client of sseClients.values()) {
    try {
      client.res.write(payload);
    } catch {
      sseClients.delete(client.id);
    }
  }
}

// ---------------------------------------------------------------------------
// Audit Logging Helper (Append-Only)
// ---------------------------------------------------------------------------
function writeAuditLog(params: {
  actorUid: string;
  actorRole: RoleId;
  actionType: string;
  resourceType: string;
  resourceId: string;
  summary: string;
  previousState?: string | null;
  newState?: string | null;
  severity?: 'info' | 'warning' | 'critical';
  userAgent?: string | null;
}) {
  const id = makeId('aud');
  db.prepare(
    `INSERT INTO audit_logs (
      id, actor_uid, actor_role, action_type, resource_type, resource_id,
      summary, previous_state, new_state, severity, user_agent, timestamp
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    params.actorUid,
    params.actorRole,
    params.actionType,
    params.resourceType,
    params.resourceId.slice(0, 128),
    params.summary.slice(0, 400),
    params.previousState ? params.previousState.slice(0, 400) : null,
    params.newState ? params.newState.slice(0, 400) : null,
    params.severity || 'info',
    params.userAgent ? params.userAgent.slice(0, 240) : null,
    nowIso(),
  );
  broadcastEvent('audit_logs');
}

// ---------------------------------------------------------------------------
// Row Mappers
// ---------------------------------------------------------------------------
interface DbUserRow {
  uid: string;
  email: string;
  role: RoleId;
  permissions_json: string;
  status: 'active' | 'suspended';
  department: string;
  last_active_at: string | null;
  created_at: string;
  updated_at: string;
}

function mapUser(row: DbUserRow) {
  let permissions: PermissionKey[] = [];
  try {
    permissions = JSON.parse(row.permissions_json);
  } catch {
    permissions = [];
  }
  return {
    uid: row.uid,
    email: row.email,
    role: row.role,
    permissions,
    status: row.status,
    department: row.department,
    lastActiveAt: row.last_active_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapComplaint(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    referenceCode: String(row.reference_code),
    authorUid: String(row.author_uid),
    authorEmailMasked: String(row.author_email_masked),
    title: String(row.title),
    description: String(row.description),
    category: String(row.category),
    priority: String(row.priority),
    status: String(row.status),
    isConfidential: Boolean(row.is_confidential),
    assignedOffice: String(row.assigned_office),
    assignedToUid: row.assigned_to_uid ? String(row.assigned_to_uid) : null,
    resolutionNote: row.resolution_note ? String(row.resolution_note) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapAudit(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    actorUid: String(row.actor_uid),
    actorRole: String(row.actor_role),
    actionType: String(row.action_type),
    resourceType: String(row.resource_type),
    resourceId: String(row.resource_id),
    summary: String(row.summary),
    previousState: row.previous_state ? String(row.previous_state) : null,
    newState: row.new_state ? String(row.new_state) : null,
    severity: String(row.severity),
    userAgent: row.user_agent ? String(row.user_agent) : null,
    timestamp: String(row.timestamp),
  };
}

function mapNotification(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    recipientUid: String(row.recipient_uid),
    complaintId: String(row.complaint_id),
    referenceCode: String(row.reference_code),
    title: String(row.title),
    message: String(row.message),
    isRead: Boolean(row.is_read),
    createdAt: String(row.created_at),
    readAt: row.read_at ? String(row.read_at) : null,
  };
}

function mapSession(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    uid: String(row.uid),
    role: String(row.role),
    status: row.status === 'online' ? 'online' : 'idle',
    deviceSummary: String(row.device_summary),
    startedAt: String(row.login_at),
    lastActivityAt: String(row.last_activity_at),
  };
}

// ---------------------------------------------------------------------------
// Active Role Context Middleware (Direct Workspace Access, No Login Gate)
// ---------------------------------------------------------------------------
interface WorkspaceRequest extends Request {
  actorUser?: ReturnType<typeof mapUser>;
}

function hasPerm(user: ReturnType<typeof mapUser>, perm: PermissionKey): boolean {
  if (user.status !== 'active') return false;
  if (user.role === 'super_admin') return true;
  return user.permissions.includes(perm);
}

function resolveActor(
  req: WorkspaceRequest,
  res: Response,
  next: NextFunction,
) {
  const requestedUid =
    typeof req.headers['x-actor-uid'] === 'string' && req.headers['x-actor-uid'].trim()
      ? req.headers['x-actor-uid'].trim()
      : 'acct_sys_admin';

  let userRow = db
    .prepare('SELECT * FROM users WHERE uid = ?')
    .get(requestedUid) as unknown as DbUserRow | undefined;

  if (!userRow) {
    userRow = db
      .prepare("SELECT * FROM users WHERE role = 'super_admin' ORDER BY created_at ASC LIMIT 1")
      .get() as unknown as DbUserRow | undefined;
  }

  if (!userRow) {
    res.status(500).json({ error: 'Workspace role profile is unavailable.' });
    return;
  }

  const ts = nowIso();
  db.prepare('UPDATE users SET last_active_at = ? WHERE uid = ?').run(ts, userRow.uid);

  const sessionId = `ses_${userRow.uid}`;
  const existingSession = db
    .prepare('SELECT id FROM sessions WHERE id = ?')
    .get(sessionId);

  if (existingSession) {
    db.prepare(
      "UPDATE sessions SET status = 'online', role = ?, device_summary = ?, last_activity_at = ? WHERE id = ?",
    ).run(
      userRow.role,
      getDeviceSummary(req.headers['user-agent']),
      ts,
      sessionId,
    );
  } else {
    db.prepare(
      `INSERT INTO sessions (id, uid, role, status, device_summary, login_at, last_activity_at)
       VALUES (?, ?, ?, 'online', ?, ?, ?)`,
    ).run(
      sessionId,
      userRow.uid,
      userRow.role,
      getDeviceSummary(req.headers['user-agent']),
      ts,
      ts,
    );
  }

  req.actorUser = mapUser(userRow);
  next();
}

// ---------------------------------------------------------------------------
// Express App & API Routes
// ---------------------------------------------------------------------------
const app = express();
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Active workspace context + available role views for RBAC testing
app.get('/api/workspace/context', resolveActor, (req: WorkspaceRequest, res) => {
  const actor = req.actorUser!;
  const accounts = (
    db
      .prepare('SELECT * FROM users ORDER BY created_at ASC LIMIT 50')
      .all() as unknown as DbUserRow[]
  ).map(mapUser);
  res.json({
    actor,
    accounts,
  });
});

app.post('/api/workspace/switch-role', resolveActor, (req: WorkspaceRequest, res) => {
  const prevActor = req.actorUser!;
  const targetUid = typeof req.body?.uid === 'string' ? req.body.uid.trim() : '';
  const targetRow = db
    .prepare('SELECT * FROM users WHERE uid = ?')
    .get(targetUid) as unknown as DbUserRow | undefined;

  if (!targetRow) {
    res.status(404).json({ error: 'Target account not found.' });
    return;
  }

  const nextActor = mapUser(targetRow);
  writeAuditLog({
    actorUid: nextActor.uid,
    actorRole: nextActor.role,
    actionType: 'ROLE_CONTEXT_SWITCHED',
    resourceType: 'access',
    resourceId: nextActor.uid,
    summary: `Switched active workspace role view to ${DEFAULT_ROLES[nextActor.role].label}`,
    previousState: `role=${prevActor.role}`,
    newState: `role=${nextActor.role}`,
    severity: 'info',
    userAgent: req.headers['user-agent'] || null,
  });

  broadcastEvent('sessions');
  res.json({ actor: nextActor });
});

// SSE Real-Time Monitoring Stream
app.get('/api/stream', resolveActor, (req: WorkspaceRequest, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const clientId = makeId('sse');
  sseClients.set(clientId, { id: clientId, res });
  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);

  const keepAlive = setInterval(() => {
    try {
      res.write(': keepalive\n\n');
    } catch {
      clearInterval(keepAlive);
      sseClients.delete(clientId);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(keepAlive);
    sseClients.delete(clientId);
  });
});

// ---------------------------------------------------------------------------
// Complaints Routes (RBAC Enforced)
// ---------------------------------------------------------------------------
app.get('/api/complaints', resolveActor, (req: WorkspaceRequest, res) => {
  const user = req.actorUser!;
  const canReadAll =
    user.role === 'super_admin' ||
    user.role === 'sas_officer' ||
    user.role === 'faculty_reviewer' ||
    user.role === 'auditor' ||
    hasPerm(user, 'complaints:read_all');

  const rows = canReadAll
    ? (db
        .prepare('SELECT * FROM complaints ORDER BY created_at DESC LIMIT 100')
        .all() as Record<string, unknown>[])
    : (db
        .prepare(
          'SELECT * FROM complaints WHERE author_uid = ? ORDER BY created_at DESC LIMIT 100',
        )
        .all(user.uid) as Record<string, unknown>[]);

  res.json({ complaints: rows.map(mapComplaint) });
});

app.post('/api/complaints', resolveActor, (req: WorkspaceRequest, res) => {
  const user = req.actorUser!;
  if (!hasPerm(user, 'complaints:create')) {
    res.status(403).json({ error: 'Permission denied to submit concerns.' });
    return;
  }

  const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 160) : '';
  const description =
    typeof req.body?.description === 'string'
      ? req.body.description.trim().slice(0, 3000)
      : '';
  const category = req.body?.category;
  const priority = req.body?.priority;
  const assignedOffice =
    typeof req.body?.assignedOffice === 'string' && req.body.assignedOffice.trim()
      ? req.body.assignedOffice.trim().slice(0, 100)
      : 'Student Affairs & Services Office';
  const isConfidential = Boolean(req.body?.isConfidential);

  if (title.length < 4) {
    res.status(400).json({ error: 'Title must be at least 4 characters.' });
    return;
  }
  if (description.length < 10) {
    res.status(400).json({ error: 'Description must be at least 10 characters.' });
    return;
  }
  if (!VALID_CATEGORIES.includes(category)) {
    res.status(400).json({ error: 'Invalid concern category.' });
    return;
  }
  if (!VALID_PRIORITIES.includes(priority)) {
    res.status(400).json({ error: 'Invalid priority level.' });
    return;
  }

  const id = makeId('cmp');
  const referenceCode = `SAS-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const ts = nowIso();

  db.prepare(
    `INSERT INTO complaints (
      id, reference_code, author_uid, author_email_masked, title, description,
      category, priority, status, is_confidential, assigned_office, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Submitted', ?, ?, ?, ?)`,
  ).run(
    id,
    referenceCode,
    user.uid,
    maskEmail(user.email),
    title,
    description,
    category,
    priority,
    isConfidential ? 1 : 0,
    assignedOffice,
    ts,
    ts,
  );

  const notifId = makeId('ntf');
  db.prepare(
    `INSERT INTO notifications (
      id, recipient_uid, complaint_id, reference_code, title, message, is_read, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, 0, ?)`,
  ).run(
    notifId,
    user.uid,
    id,
    referenceCode,
    'Concern Recorded',
    `Your concern (${referenceCode}) has been logged and routed to ${assignedOffice}.`,
    ts,
  );

  writeAuditLog({
    actorUid: user.uid,
    actorRole: user.role,
    actionType: 'COMPLAINT_CREATED',
    resourceType: 'complaint',
    resourceId: id,
    summary: `Submitted ${category} concern ${referenceCode} (${priority} priority)`,
    newState: `status=Submitted; office=${assignedOffice}`,
    severity: priority === 'Urgent' ? 'warning' : 'info',
    userAgent: req.headers['user-agent'] || null,
  });

  broadcastEvent('complaints');
  broadcastEvent('notifications');

  const row = db
    .prepare('SELECT * FROM complaints WHERE id = ?')
    .get(id) as Record<string, unknown>;
  res.status(201).json({ complaint: mapComplaint(row) });
});

app.patch('/api/complaints/:id', resolveActor, (req: WorkspaceRequest, res) => {
  const user = req.actorUser!;
  const id = String(req.params.id || '');
  const existing = db.prepare('SELECT * FROM complaints WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Complaint record not found.' });
    return;
  }

  const canUpdateStatus =
    user.role === 'super_admin' ||
    user.role === 'sas_officer' ||
    user.role === 'faculty_reviewer' ||
    hasPerm(user, 'complaints:update_status');
  const canAssign =
    user.role === 'super_admin' ||
    user.role === 'sas_officer' ||
    hasPerm(user, 'complaints:assign');

  if (!canUpdateStatus) {
    res.status(403).json({ error: 'Permission denied to update case status.' });
    return;
  }

  if (existing.status === 'Closed' && user.role !== 'super_admin') {
    res
      .status(403)
      .json({ error: 'Closed cases are locked and require System Administrator override.' });
    return;
  }

  const nextStatus = req.body?.status;
  const nextPriority = req.body?.priority;
  const nextOffice =
    canAssign && typeof req.body?.assignedOffice === 'string' && req.body.assignedOffice.trim()
      ? req.body.assignedOffice.trim().slice(0, 100)
      : String(existing.assigned_office);
  const nextNote =
    typeof req.body?.resolutionNote === 'string'
      ? req.body.resolutionNote.trim().slice(0, 1500)
      : existing.resolution_note
        ? String(existing.resolution_note)
        : null;

  if (!VALID_STATUSES.includes(nextStatus)) {
    res.status(400).json({ error: 'Invalid status transition.' });
    return;
  }
  if (!VALID_PRIORITIES.includes(nextPriority)) {
    res.status(400).json({ error: 'Invalid priority.' });
    return;
  }

  const ts = nowIso();
  const prevState = `status=${existing.status}; office=${existing.assigned_office}; priority=${existing.priority}`;
  const newState = `status=${nextStatus}; office=${nextOffice}; priority=${nextPriority}`;

  db.prepare(
    `UPDATE complaints
     SET status = ?, priority = ?, assigned_office = ?, assigned_to_uid = ?, resolution_note = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    nextStatus,
    nextPriority,
    nextOffice,
    canAssign ? user.uid : existing.assigned_to_uid ? String(existing.assigned_to_uid) : null,
    nextNote,
    ts,
    id,
  );

  if (existing.status !== nextStatus || (nextNote || '') !== (existing.resolution_note || '')) {
    const notifId = makeId('ntf');
    db.prepare(
      `INSERT INTO notifications (
        id, recipient_uid, complaint_id, reference_code, title, message, is_read, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 0, ?)`,
    ).run(
      notifId,
      String(existing.author_uid),
      id,
      String(existing.reference_code),
      `Status Update: ${nextStatus}`,
      `Case ${existing.reference_code} moved to ${nextStatus}${
        nextNote ? ' with an updated officer note.' : '.'
      }`,
      ts,
    );
    broadcastEvent('notifications');
  }

  writeAuditLog({
    actorUid: user.uid,
    actorRole: user.role,
    actionType: 'COMPLAINT_STATUS_CHANGED',
    resourceType: 'complaint',
    resourceId: id,
    summary: `Updated case ${existing.reference_code} from ${existing.status} to ${nextStatus}`,
    previousState: prevState,
    newState,
    severity: nextStatus === 'Closed' || nextStatus === 'Resolved' ? 'info' : 'warning',
    userAgent: req.headers['user-agent'] || null,
  });

  broadcastEvent('complaints');

  const updated = db
    .prepare('SELECT * FROM complaints WHERE id = ?')
    .get(id) as Record<string, unknown>;
  res.json({ complaint: mapComplaint(updated) });
});

app.delete('/api/complaints/:id', resolveActor, (req: WorkspaceRequest, res) => {
  const user = req.actorUser!;
  if (user.role !== 'super_admin' && !hasPerm(user, 'complaints:delete')) {
    res.status(403).json({ error: 'Permission denied to delete records.' });
    return;
  }

  const id = String(req.params.id || '');
  const existing = db.prepare('SELECT * FROM complaints WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Complaint record not found.' });
    return;
  }

  db.prepare('DELETE FROM complaints WHERE id = ?').run(id);

  writeAuditLog({
    actorUid: user.uid,
    actorRole: user.role,
    actionType: 'COMPLAINT_DELETED',
    resourceType: 'complaint',
    resourceId: id,
    summary: `Removed complaint record ${existing.reference_code} (${existing.category})`,
    previousState: `status=${existing.status}; title=${String(existing.title).slice(0, 60)}`,
    severity: 'critical',
    userAgent: req.headers['user-agent'] || null,
  });

  broadcastEvent('complaints');
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Notifications Routes
// ---------------------------------------------------------------------------
app.get('/api/notifications', resolveActor, (req: WorkspaceRequest, res) => {
  const user = req.actorUser!;
  const rows = db
    .prepare(
      'SELECT * FROM notifications WHERE recipient_uid = ? ORDER BY created_at DESC LIMIT 50',
    )
    .all(user.uid) as Record<string, unknown>[];
  res.json({ notifications: rows.map(mapNotification) });
});

app.patch('/api/notifications/:id/read', resolveActor, (req: WorkspaceRequest, res) => {
  const user = req.actorUser!;
  const id = String(req.params.id || '');
  const existing = db
    .prepare('SELECT * FROM notifications WHERE id = ? AND recipient_uid = ?')
    .get(id, user.uid);

  if (!existing) {
    res.status(404).json({ error: 'Notification not found.' });
    return;
  }

  const ts = nowIso();
  db.prepare('UPDATE notifications SET is_read = 1, read_at = ? WHERE id = ?').run(ts, id);
  broadcastEvent('notifications');
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Audit Logs Routes (Immutable)
// ---------------------------------------------------------------------------
app.get('/api/audit-logs', resolveActor, (req: WorkspaceRequest, res) => {
  const user = req.actorUser!;
  const canReadAll =
    user.role === 'super_admin' ||
    user.role === 'auditor' ||
    hasPerm(user, 'audit_logs:read');

  const rows = canReadAll
    ? (db
        .prepare('SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT 100')
        .all() as Record<string, unknown>[])
    : (db
        .prepare(
          'SELECT * FROM audit_logs WHERE actor_uid = ? ORDER BY timestamp DESC LIMIT 50',
        )
        .all(user.uid) as Record<string, unknown>[]);

  res.json({ logs: rows.map(mapAudit) });
});

app.post('/api/audit-logs/export-event', resolveActor, (req: WorkspaceRequest, res) => {
  const user = req.actorUser!;
  const resourceId =
    typeof req.body?.resourceId === 'string'
      ? req.body.resourceId.slice(0, 64)
      : 'report_export';
  const summary =
    typeof req.body?.summary === 'string'
      ? req.body.summary.slice(0, 400)
      : 'Exported compliance dataset';

  writeAuditLog({
    actorUid: user.uid,
    actorRole: user.role,
    actionType: 'REPORT_EXPORTED',
    resourceType: 'report',
    resourceId,
    summary,
    severity: 'info',
    userAgent: req.headers['user-agent'] || null,
  });

  res.status(201).json({ ok: true });
});

// ---------------------------------------------------------------------------
// Activity Sessions Monitoring Routes
// ---------------------------------------------------------------------------
app.get('/api/sessions', resolveActor, (req: WorkspaceRequest, res) => {
  const user = req.actorUser!;
  const canViewAll =
    user.role === 'super_admin' ||
    user.role === 'auditor' ||
    hasPerm(user, 'analytics:view');

  const rows = canViewAll
    ? (db
        .prepare('SELECT * FROM sessions ORDER BY last_activity_at DESC LIMIT 30')
        .all() as Record<string, unknown>[])
    : (db
        .prepare(
          'SELECT * FROM sessions WHERE uid = ? ORDER BY last_activity_at DESC LIMIT 15',
        )
        .all(user.uid) as Record<string, unknown>[]);

  res.json({ sessions: rows.map(mapSession) });
});

// ---------------------------------------------------------------------------
// Admin RBAC & Data Permissions Management Routes
// ---------------------------------------------------------------------------
app.get('/api/admin/users', resolveActor, (req: WorkspaceRequest, res) => {
  const user = req.actorUser!;
  if (
    user.role !== 'super_admin' &&
    user.role !== 'auditor' &&
    !hasPerm(user, 'users:read')
  ) {
    res.status(403).json({ error: 'Permission denied to view user directory.' });
    return;
  }

  const rows = db
    .prepare('SELECT * FROM users ORDER BY created_at ASC LIMIT 100')
    .all() as unknown as DbUserRow[];
  res.json({ users: rows.map(mapUser) });
});

app.post('/api/admin/users', resolveActor, (req: WorkspaceRequest, res) => {
  const actor = req.actorUser!;
  if (actor.role !== 'super_admin' && !hasPerm(actor, 'users:manage_roles')) {
    res.status(403).json({ error: 'Permission denied to add user accounts.' });
    return;
  }

  const email =
    typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const role = VALID_ROLES.includes(req.body?.role)
    ? (req.body.role as RoleId)
    : 'student';
  const department =
    typeof req.body?.department === 'string' && req.body.department.trim()
      ? req.body.department.trim().slice(0, 100)
      : 'General Student Body';

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    res.status(400).json({ error: 'Please provide a valid institutional email.' });
    return;
  }
  if (role === 'super_admin' && actor.role !== 'super_admin') {
    res.status(403).json({ error: 'Only System Administrators can create super_admin accounts.' });
    return;
  }

  const existing = db.prepare('SELECT uid FROM users WHERE email = ?').get(email);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const roleTemplate = db
    .prepare('SELECT permissions_json FROM roles WHERE id = ?')
    .get(role) as { permissions_json: string } | undefined;
  const permsJson = roleTemplate
    ? roleTemplate.permissions_json
    : JSON.stringify(DEFAULT_ROLES[role].permissions);

  const uid = makeId('usr');
  const ts = nowIso();
  db.prepare(
    `INSERT INTO users (
      uid, email, password_hash, role, permissions_json, status, department,
      last_login_at, last_active_at, created_at, updated_at
    ) VALUES (?, ?, '', ?, ?, 'active', ?, ?, ?, ?, ?)`,
  ).run(uid, email, role, permsJson, department, ts, ts, ts, ts);

  writeAuditLog({
    actorUid: actor.uid,
    actorRole: actor.role,
    actionType: 'ROLE_ASSIGNED',
    resourceType: 'user',
    resourceId: uid,
    summary: `Provisioned account ${email} with role ${DEFAULT_ROLES[role].label}`,
    newState: `role=${role}; dept=${department}`,
    severity: role === 'super_admin' ? 'critical' : 'info',
    userAgent: req.headers['user-agent'] || null,
  });

  broadcastEvent('users');
  const created = db
    .prepare('SELECT * FROM users WHERE uid = ?')
    .get(uid) as unknown as DbUserRow;
  res.status(201).json({ user: mapUser(created) });
});

app.get('/api/admin/roles', resolveActor, (_req, res) => {
  const rows = db.prepare('SELECT * FROM roles').all() as Record<string, unknown>[];
  const roles = rows.map((r) => ({
    id: String(r.id) as RoleId,
    label: String(r.label),
    description: String(r.description),
    permissions: JSON.parse(String(r.permissions_json)) as PermissionKey[],
    updatedBy: String(r.updated_by),
    updatedAt: String(r.updated_at),
  }));
  res.json({ roles });
});

app.put('/api/admin/roles/:roleId', resolveActor, (req: WorkspaceRequest, res) => {
  const user = req.actorUser!;
  if (user.role !== 'super_admin') {
    res.status(403).json({ error: 'Only System Administrators can edit role templates.' });
    return;
  }

  const roleId = req.params.roleId as RoleId;
  if (!VALID_ROLES.includes(roleId) || roleId === 'super_admin') {
    res.status(400).json({ error: 'Invalid or protected role template.' });
    return;
  }

  const rawPerms = Array.isArray(req.body?.permissions) ? req.body.permissions : [];
  const filteredPerms = rawPerms.filter(
    (p: unknown): p is PermissionKey =>
      typeof p === 'string' && VALID_PERMISSIONS.includes(p as PermissionKey),
  );

  const ts = nowIso();
  db.prepare(
    'UPDATE roles SET permissions_json = ?, updated_by = ?, updated_at = ? WHERE id = ?',
  ).run(JSON.stringify(filteredPerms), user.uid, ts, roleId);

  writeAuditLog({
    actorUid: user.uid,
    actorRole: user.role,
    actionType: 'PERMISSION_UPDATED',
    resourceType: 'role',
    resourceId: roleId,
    summary: `Saved ${DEFAULT_ROLES[roleId].label} permission template (${filteredPerms.length} permissions)`,
    newState: `role=${roleId}; count=${filteredPerms.length}`,
    severity: 'warning',
    userAgent: req.headers['user-agent'] || null,
  });

  broadcastEvent('roles');
  res.json({ ok: true, permissions: filteredPerms });
});

app.patch('/api/admin/users/:uid', resolveActor, (req: WorkspaceRequest, res) => {
  const actor = req.actorUser!;
  const targetUid = String(req.params.uid || '');

  const canManageRoles = actor.role === 'super_admin' || hasPerm(actor, 'users:manage_roles');
  const canManagePerms =
    actor.role === 'super_admin' || hasPerm(actor, 'users:manage_permissions');

  if (!canManageRoles && !canManagePerms) {
    res.status(403).json({ error: 'Permission denied to modify user access.' });
    return;
  }

  const targetRow = db
    .prepare('SELECT * FROM users WHERE uid = ?')
    .get(targetUid) as unknown as DbUserRow | undefined;
  if (!targetRow) {
    res.status(404).json({ error: 'Target user not found.' });
    return;
  }

  const ts = nowIso();
  const prevUser = mapUser(targetRow);

  if (typeof req.body?.role === 'string') {
    if (!canManageRoles || targetUid === actor.uid) {
      res.status(403).json({ error: 'Cannot alter role for this account.' });
      return;
    }
    const nextRole = req.body.role as RoleId;
    if (!VALID_ROLES.includes(nextRole)) {
      res.status(400).json({ error: 'Invalid role specified.' });
      return;
    }
    if (nextRole === 'super_admin' && actor.role !== 'super_admin') {
      res.status(403).json({ error: 'Only System Administrators can grant super_admin.' });
      return;
    }

    const roleTemplate = db
      .prepare('SELECT permissions_json FROM roles WHERE id = ?')
      .get(nextRole) as { permissions_json: string } | undefined;
    const nextPermsJson = roleTemplate
      ? roleTemplate.permissions_json
      : JSON.stringify(DEFAULT_ROLES[nextRole].permissions);

    db.prepare(
      'UPDATE users SET role = ?, permissions_json = ?, updated_at = ? WHERE uid = ?',
    ).run(nextRole, nextPermsJson, ts, targetUid);

    db.prepare("UPDATE sessions SET role = ? WHERE uid = ? AND status = 'online'").run(
      nextRole,
      targetUid,
    );

    writeAuditLog({
      actorUid: actor.uid,
      actorRole: actor.role,
      actionType: 'ROLE_ASSIGNED',
      resourceType: 'user',
      resourceId: targetUid,
      summary: `Assigned role ${DEFAULT_ROLES[nextRole].label} to account ${targetUid.slice(0, 12)}`,
      previousState: `role=${prevUser.role}`,
      newState: `role=${nextRole}`,
      severity: nextRole === 'super_admin' ? 'critical' : 'warning',
      userAgent: req.headers['user-agent'] || null,
    });
  }

  if (req.body?.status === 'active' || req.body?.status === 'suspended') {
    if (!canManageRoles || targetUid === actor.uid) {
      res.status(403).json({ error: 'Cannot alter account status for this user.' });
      return;
    }
    const nextStatus = req.body.status;
    db.prepare('UPDATE users SET status = ?, updated_at = ? WHERE uid = ?').run(
      nextStatus,
      ts,
      targetUid,
    );

    if (nextStatus === 'suspended') {
      db.prepare(
        "UPDATE sessions SET status = 'idle' WHERE uid = ? AND status = 'online'",
      ).run(targetUid);
    }

    writeAuditLog({
      actorUid: actor.uid,
      actorRole: actor.role,
      actionType: 'USER_STATUS_CHANGED',
      resourceType: 'user',
      resourceId: targetUid,
      summary: `Changed account status for ${targetUid.slice(0, 12)} to ${nextStatus}`,
      previousState: `status=${prevUser.status}`,
      newState: `status=${nextStatus}`,
      severity: nextStatus === 'suspended' ? 'critical' : 'warning',
      userAgent: req.headers['user-agent'] || null,
    });
  }

  if (Array.isArray(req.body?.permissions)) {
    if (!canManagePerms) {
      res.status(403).json({ error: 'Permission denied to edit granular permissions.' });
      return;
    }
    const filteredPerms = req.body.permissions.filter(
      (p: unknown): p is PermissionKey =>
        typeof p === 'string' && VALID_PERMISSIONS.includes(p as PermissionKey),
    );
    const nextDept =
      typeof req.body?.department === 'string' && req.body.department.trim()
        ? req.body.department.trim().slice(0, 100)
        : prevUser.department;

    db.prepare(
      'UPDATE users SET permissions_json = ?, department = ?, updated_at = ? WHERE uid = ?',
    ).run(JSON.stringify(filteredPerms), nextDept, ts, targetUid);

    writeAuditLog({
      actorUid: actor.uid,
      actorRole: actor.role,
      actionType: 'PERMISSION_UPDATED',
      resourceType: 'user',
      resourceId: targetUid,
      summary: `Updated granular permissions (${filteredPerms.length} keys) for account ${targetUid.slice(0, 12)}`,
      previousState: `perms=${prevUser.permissions.length}`,
      newState: `perms=${filteredPerms.length}; dept=${nextDept}`,
      severity: 'warning',
      userAgent: req.headers['user-agent'] || null,
    });
  }

  broadcastEvent('users');
  broadcastEvent('sessions');

  const updated = db
    .prepare('SELECT * FROM users WHERE uid = ?')
    .get(targetUid) as unknown as DbUserRow;
  res.json({ user: mapUser(updated) });
});

// Explicit Admin Sample Dataset Initialization (no personal names)
app.post('/api/admin/seed', resolveActor, (req: WorkspaceRequest, res) => {
  const user = req.actorUser!;
  if (user.role !== 'super_admin') {
    res.status(403).json({ error: 'Only System Administrators can seed sample records.' });
    return;
  }

  const samples = [
    {
      title: 'Laboratory Equipment Calibration & Projector Malfunction in Room 304',
      description:
        'Two laboratory workstations and the main overhead projector have been intermittently shutting down during afternoon instruction blocks.',
      category: 'School Facilities',
      priority: 'High',
      status: 'Investigating',
      assignedOffice: 'Campus Facilities & Maintenance',
      isConfidential: 0,
      resolutionNote: 'Facilities technician assigned for electrical load inspection.',
    },
    {
      title: 'Delayed Transcript Release & Clearance Verification Queue',
      description:
        'Online clearance verification has remained in pending state for five business days despite completed department sign-offs.',
      category: 'Student Services',
      priority: 'Medium',
      status: 'Under Review',
      assignedOffice: 'Registrar & Records Office',
      isConfidential: 0,
      resolutionNote: null,
    },
    {
      title: 'Course Syllabus Alignment & Assessment Rubric Inquiry',
      description:
        'Requesting review of midterm laboratory weightings compared with the published departmental syllabus.',
      category: 'Academic Activities',
      priority: 'Medium',
      status: 'Action Taken',
      assignedOffice: 'Academic Affairs Division',
      isConfidential: 1,
      resolutionNote: 'Academic unit issued clarified grading breakdown to section.',
    },
    {
      title: 'Scholarship Stipend Disbursement Schedule Clarification',
      description:
        'Students under the institutional grant program have not received updated release dates for the current term.',
      category: 'Administrative Processes',
      priority: 'Urgent',
      status: 'Submitted',
      assignedOffice: 'Administrative & Finance Office',
      isConfidential: 0,
      resolutionNote: null,
    },
    {
      title: 'Extended Library Quiet Study Zone Hours During Examination Week',
      description:
        'Request to extend evening study hall accessibility and reserve power outlets during final assessments.',
      category: 'Other Campus Matters',
      priority: 'Low',
      status: 'Resolved',
      assignedOffice: 'Student Affairs & Services Office',
      isConfidential: 0,
      resolutionNote: 'Approved extended study hours from 07:00 to 21:00 during finals.',
    },
  ];

  const ts = nowIso();
  const insertStmt = db.prepare(
    `INSERT OR IGNORE INTO complaints (
      id, reference_code, author_uid, author_email_masked, title, description,
      category, priority, status, is_confidential, assigned_office, resolution_note,
      created_at, updated_at
    ) VALUES (?, ?, ?, 'st***@campus.edu', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const id = makeId(`cmp_seed_${i}`);
    const refCode = `SAS-2026-${Math.floor(1000 + Math.random() * 8999)}`;
    insertStmt.run(
      id,
      refCode,
      'acct_student_01',
      s.title,
      s.description,
      s.category,
      s.priority,
      s.status,
      s.isConfidential,
      s.assignedOffice,
      s.resolutionNote,
      ts,
      ts,
    );
  }

  writeAuditLog({
    actorUid: user.uid,
    actorRole: user.role,
    actionType: 'COMPLAINT_CREATED',
    resourceType: 'complaint',
    resourceId: 'sample_dataset_batch',
    summary: 'Initialized 5 baseline concern records for operational testing',
    severity: 'info',
    userAgent: req.headers['user-agent'] || null,
  });

  broadcastEvent('complaints');
  res.status(201).json({ ok: true });
});

// ---------------------------------------------------------------------------
// Vite Dev Middleware / Production Static Hosting (Port 3000)
// ---------------------------------------------------------------------------
const PORT = Number(process.env.PORT || 3000);

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
