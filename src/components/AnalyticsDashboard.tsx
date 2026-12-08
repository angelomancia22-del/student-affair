import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  Activity,
  CheckCircle2,
  ClipboardList,
  ShieldCheck,
  Users,
  MonitorSmartphone,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatShortTime, formatTimestamp } from '../lib/export';
import {
  AuditLogRecord,
  COMPLAINT_CATEGORIES,
  COMPLAINT_STATUSES,
  ComplaintRecord,
  DEFAULT_ROLE_CATALOG,
  UserSessionRecord,
} from '../types/rbac';

function severityStyle(severity: AuditLogRecord['severity']): string {
  switch (severity) {
    case 'critical':
      return 'text-red-700 font-semibold';
    case 'warning':
      return 'text-amber-700 font-medium';
    default:
      return 'text-slate-600';
  }
}

export function AnalyticsDashboard({
  onNavigate,
}: {
  onNavigate: (tab: 'complaints' | 'audit' | 'rbac') => void;
}) {
  const { firebaseUser, profile, hasPermission, isAdmin, isStaff, isAuditor } = useAuth();
  const [complaints, setComplaints] = useState<ComplaintRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [sessions, setSessions] = useState<UserSessionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [hoveredCategory, setHoveredCategory] = useState<string | null>(null);

  const canReadAllComplaints =
    isAdmin || isStaff || isAuditor || hasPermission('complaints:read_all');
  const canReadAllAudit =
    isAdmin || isAuditor || hasPermission('audit_logs:read');
  const canViewAllSessions =
    isAdmin || isAuditor || hasPermission('analytics:view');

  useEffect(() => {
    if (!firebaseUser?.uid || !profile) return;
    setLoading(true);

    const cmpQuery = canReadAllComplaints
      ? query(collection(db, 'complaints'), orderBy('createdAt', 'desc'), limit(100))
      : query(
          collection(db, 'complaints'),
          where('authorUid', '==', firebaseUser.uid),
          orderBy('createdAt', 'desc'),
          limit(50),
        );

    const audQuery = canReadAllAudit
      ? query(collection(db, 'audit_logs'), orderBy('timestamp', 'desc'), limit(40))
      : query(
          collection(db, 'audit_logs'),
          where('actorUid', '==', firebaseUser.uid),
          orderBy('timestamp', 'desc'),
          limit(30),
        );

    const sesQuery = canViewAllSessions
      ? query(collection(db, 'sessions'), orderBy('lastActivityAt', 'desc'), limit(25))
      : query(
          collection(db, 'sessions'),
          where('uid', '==', firebaseUser.uid),
          orderBy('lastActivityAt', 'desc'),
          limit(15),
        );

    const unsubCmp = onSnapshot(
      cmpQuery,
      (snap) => {
        setComplaints(snap.docs.map((d) => d.data() as ComplaintRecord));
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'complaints');
      },
    );

    const unsubAud = onSnapshot(
      audQuery,
      (snap) => {
        setAuditLogs(snap.docs.map((d) => d.data() as AuditLogRecord));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'audit_logs');
      },
    );

    const unsubSes = onSnapshot(
      sesQuery,
      (snap) => {
        setSessions(snap.docs.map((d) => d.data() as UserSessionRecord));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'sessions');
      },
    );

    return () => {
      unsubCmp();
      unsubAud();
      unsubSes();
    };
  }, [
    firebaseUser?.uid,
    profile,
    canReadAllComplaints,
    canReadAllAudit,
    canViewAllSessions,
  ]);

  const metrics = useMemo(() => {
    const total = complaints.length;
    const resolved = complaints.filter(
      (c) => c.status === 'Resolved' || c.status === 'Closed',
    ).length;
    const openUrgent = complaints.filter(
      (c) =>
        (c.priority === 'Urgent' || c.priority === 'High') &&
        c.status !== 'Resolved' &&
        c.status !== 'Closed',
    ).length;
    const resolutionRate = total > 0 ? Math.round((resolved / total) * 100) : 0;
    const onlineSessions = sessions.filter((s) => s.status === 'online').length;
    return {
      total,
      resolved,
      openUrgent,
      resolutionRate,
      onlineSessions,
      auditCount: auditLogs.length,
    };
  }, [complaints, sessions, auditLogs]);

  const categoryStats = useMemo(() => {
    const counts = COMPLAINT_CATEGORIES.map((cat) => {
      const items = complaints.filter((c) => c.category === cat);
      const resolvedCount = items.filter(
        (c) => c.status === 'Resolved' || c.status === 'Closed',
      ).length;
      return {
        category: cat,
        total: items.length,
        resolved: resolvedCount,
        pending: items.length - resolvedCount,
      };
    });
    const maxVal = Math.max(1, ...counts.map((c) => c.total));
    return { counts, maxVal };
  }, [complaints]);

  const statusDistribution = useMemo(() => {
    const total = Math.max(1, complaints.length);
    return COMPLAINT_STATUSES.map((status) => {
      const count = complaints.filter((c) => c.status === status).length;
      return {
        status,
        count,
        pct: Math.round((count / total) * 100),
      };
    });
  }, [complaints]);

  const activityBuckets = useMemo(() => {
    const groups = [
      {
        label: 'Auth & Sessions',
        count: auditLogs.filter(
          (l) => l.resourceType === 'auth' || l.resourceType === 'session',
        ).length,
        color: '#1D4ED8',
      },
      {
        label: 'Concern Lifecycle',
        count: auditLogs.filter((l) => l.resourceType === 'complaint').length,
        color: '#0F766E',
      },
      {
        label: 'RBAC & Permissions',
        count: auditLogs.filter(
          (l) => l.resourceType === 'user' || l.resourceType === 'role',
        ).length,
        color: '#D97706',
      },
      {
        label: 'Reports & Alerts',
        count: auditLogs.filter(
          (l) => l.resourceType === 'report' || l.resourceType === 'notification',
        ).length,
        color: '#475569',
      },
    ];
    const max = Math.max(1, ...groups.map((g) => g.count));
    return { groups, max };
  }, [auditLogs]);

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <h2 className="font-display text-xl font-bold text-slate-900">
            Real-Time Operations &amp; Activity Monitor
          </h2>
          <p className="text-sm text-slate-600">
            Live concern telemetry, resolution distribution, active sessions, and audited
            system events.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('complaints')}
            className="min-h-[38px] px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            Open Case Queue
          </button>
          {(isAdmin || isAuditor || hasPermission('audit_logs:read')) && (
            <button
              type="button"
              onClick={() => onNavigate('audit')}
              className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              Full Audit Trail
            </button>
          )}
        </div>
      </div>

      {/* 4-Column Responsive CSS Grid KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white/90 backdrop-blur-md border border-slate-200/80 rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Total Concerns</span>
            <ClipboardList className="w-4 h-4 text-slate-400" />
          </div>
          <p className="font-mono text-2xl font-bold tabular-nums text-slate-900">
            {loading ? '—' : metrics.total}
          </p>
          <p className="text-xs text-slate-500 tabular-nums">
            {metrics.openUrgent} high or urgent priority open
          </p>
        </div>

        <div className="bg-white/90 backdrop-blur-md border border-slate-200/80 rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Resolution Rate</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="font-mono text-2xl font-bold tabular-nums text-slate-900">
            {loading ? '—' : `${metrics.resolutionRate}%`}
          </p>
          <p className="text-xs text-slate-500 tabular-nums">
            {metrics.resolved} cases resolved or closed
          </p>
        </div>

        <div className="bg-white/90 backdrop-blur-md border border-slate-200/80 rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Active Sessions</span>
            <Users className="w-4 h-4 text-blue-700" />
          </div>
          <p className="font-mono text-2xl font-bold tabular-nums text-slate-900">
            {metrics.onlineSessions}
          </p>
          <p className="text-xs text-slate-500 tabular-nums">
            {sessions.length} monitored session records
          </p>
        </div>

        <div className="bg-white/90 backdrop-blur-md border border-slate-200/80 rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Recent Audit Events</span>
            <ShieldCheck className="w-4 h-4 text-slate-500" />
          </div>
          <p className="font-mono text-2xl font-bold tabular-nums text-slate-900">
            {metrics.auditCount}
          </p>
          <p className="text-xs text-slate-500">
            Immutable append-only stream
          </p>
        </div>
      </div>

      {/* Analytics Charts Grid (CSS Grid 12-col responsive) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Category Distribution SVG Chart */}
        <div className="lg:col-span-7 bg-white/90 backdrop-blur-md border border-slate-200/80 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Concerns by Institutional Category
              </h3>
              <p className="text-xs text-slate-500">
                Real-time volume comparing pending vs resolved submissions
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-blue-700 inline-block" />
                Active
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600 inline-block" />
                Resolved
              </span>
            </div>
          </div>

          <div className="space-y-3 pt-1">
            {categoryStats.counts.map((item) => {
              const activePct = (item.pending / categoryStats.maxVal) * 100;
              const resolvedPct = (item.resolved / categoryStats.maxVal) * 100;
              const isHovered = hoveredCategory === item.category;
              return (
                <div
                  key={item.category}
                  onMouseEnter={() => setHoveredCategory(item.category)}
                  onMouseLeave={() => setHoveredCategory(null)}
                  className={`p-2 -mx-2 rounded-lg transition-colors ${
                    isHovered ? 'bg-slate-50' : ''
                  }`}
                >
                  <div className="flex items-center justify-between text-xs mb-1.5 gap-2">
                    <span className="font-medium text-slate-700 truncate">
                      {item.category}
                    </span>
                    <span className="font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {item.total} total ({item.pending} active · {item.resolved} resolved)
                    </span>
                  </div>
                  <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden flex">
                    <div
                      className="h-full bg-blue-700 transition-all duration-300"
                      style={{ width: `${activePct}%` }}
                    />
                    <div
                      className="h-full bg-emerald-600 transition-all duration-300"
                      style={{ width: `${resolvedPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Status Funnel & Activity Telemetry Chart */}
        <div className="lg:col-span-5 bg-white/90 backdrop-blur-md border border-slate-200/80 rounded-xl p-5 space-y-5">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              System Action Telemetry
            </h3>
            <p className="text-xs text-slate-500">
              Live audit event volume grouped by governance domain
            </p>
          </div>

          {/* Responsive SVG Bar Chart */}
          <div className="w-full">
            <svg
              viewBox="0 0 360 150"
              className="w-full h-auto overflow-visible"
              role="img"
              aria-label="System action volume by governance domain"
            >
              {activityBuckets.groups.map((g, i) => {
                const barWidth = 54;
                const gap = 32;
                const x = 18 + i * (barWidth + gap);
                const maxBarHeight = 95;
                const barHeight = Math.max(
                  4,
                  Math.round((g.count / activityBuckets.max) * maxBarHeight),
                );
                const y = 112 - barHeight;
                return (
                  <g key={g.label}>
                    <rect
                      x={x}
                      y={17}
                      width={barWidth}
                      height={maxBarHeight}
                      rx={6}
                      fill="#F1F5F9"
                    />
                    <rect
                      x={x}
                      y={y}
                      width={barWidth}
                      height={barHeight}
                      rx={6}
                      fill={g.color}
                    />
                    <text
                      x={x + barWidth / 2}
                      y={y - 6}
                      textAnchor="middle"
                      className="fill-slate-800 text-[11px] font-mono font-semibold"
                    >
                      {g.count}
                    </text>
                    <text
                      x={x + barWidth / 2}
                      y={132}
                      textAnchor="middle"
                      className="fill-slate-500 text-[10px]"
                    >
                      {g.label.split(' ')[0]}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="border-t border-slate-200 pt-4 space-y-2">
            <p className="text-xs font-medium text-slate-500">
              Workflow Stage Breakdown
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {statusDistribution.map((s) => (
                <div
                  key={s.status}
                  className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2"
                >
                  <p className="text-[11px] text-slate-500 truncate">{s.status}</p>
                  <p className="font-mono text-sm font-semibold tabular-nums text-slate-900">
                    {s.count}{' '}
                    <span className="text-[11px] font-normal text-slate-400">
                      ({s.pct}%)
                    </span>
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Real-Time Monitoring Component: System Audit Stream + Active User Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Live System Logs Stream */}
        <div className="lg:col-span-7 bg-white/90 backdrop-blur-md border border-slate-200/80 rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-blue-700 shrink-0" />
              <h3 className="font-display text-base font-semibold text-slate-900">
                Live System Activity Log
              </h3>
            </div>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              Latest {auditLogs.length} events
            </span>
          </div>

          {auditLogs.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No system events logged yet for this scope.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 max-h-[380px] overflow-y-auto">
              {auditLogs.slice(0, 20).map((log) => (
                <div key={log.id} className="px-5 py-3.5 hover:bg-slate-50 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-slate-800">
                        {log.actionType}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className="text-slate-500">
                        {DEFAULT_ROLE_CATALOG[log.actorRole]?.label || log.actorRole}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className={`uppercase text-[11px] ${severityStyle(log.severity)}`}>
                        {log.severity}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] tabular-nums text-slate-400">
                      {formatShortTime(log.timestamp)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">{log.summary}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* User Activity & Session Monitor */}
        <div className="lg:col-span-5 bg-white/90 backdrop-blur-md border border-slate-200/80 rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <MonitorSmartphone className="w-4 h-4 text-slate-700 shrink-0" />
              <h3 className="font-display text-base font-semibold text-slate-900">
                User Session Activity
              </h3>
            </div>
            <span className="text-xs text-slate-500 tabular-nums">
              {metrics.onlineSessions} online
            </span>
          </div>

          {sessions.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No active session records available.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 max-h-[380px] overflow-y-auto">
              {sessions.map((ses) => (
                <div key={ses.id} className="px-5 py-3.5 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono text-slate-700 truncate max-w-[180px]">
                      Acct {ses.uid.slice(0, 8)}
                    </span>
                    <span
                      className={`font-medium ${
                        ses.status === 'online' ? 'text-emerald-700' : 'text-slate-500'
                      }`}
                    >
                      {ses.status === 'online' ? 'Online' : 'Logged Out'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                    <span>{DEFAULT_ROLE_CATALOG[ses.role]?.label || ses.role}</span>
                    <span aria-hidden="true">·</span>
                    <span>{ses.deviceSummary}</span>
                  </div>
                  <p className="font-mono text-[11px] tabular-nums text-slate-400">
                    Last activity: {formatTimestamp(ses.lastActivityAt)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
