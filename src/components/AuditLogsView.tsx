import { Fragment, useEffect, useMemo, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { Download, FileJson, Search, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { recordAuditLog } from '../lib/audit';
import {
  exportAuditLogsCsv,
  exportAuditLogsJson,
  formatTimestamp,
} from '../lib/export';
import {
  AuditLogRecord,
  AuditSeverity,
  DEFAULT_ROLE_CATALOG,
} from '../types/rbac';

function severityLabelStyle(sev: AuditSeverity): string {
  switch (sev) {
    case 'critical':
      return 'text-red-700 font-semibold';
    case 'warning':
      return 'text-amber-700 font-medium';
    default:
      return 'text-slate-600';
  }
}

export function AuditLogsView() {
  const { firebaseUser, profile, hasPermission, isAdmin, isAuditor } = useAuth();
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [severityFilter, setSeverityFilter] = useState<'all' | AuditSeverity>('all');
  const [resourceFilter, setResourceFilter] = useState<string>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const canReadAll = isAdmin || isAuditor || hasPermission('audit_logs:read');
  const canExport = isAdmin || isAuditor || hasPermission('audit_logs:export');

  useEffect(() => {
    if (!firebaseUser?.uid || !profile) return;
    setLoading(true);

    const q = canReadAll
      ? query(collection(db, 'audit_logs'), orderBy('timestamp', 'desc'), limit(100))
      : query(
          collection(db, 'audit_logs'),
          where('actorUid', '==', firebaseUser.uid),
          orderBy('timestamp', 'desc'),
          limit(50),
        );

    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        setLogs(snap.docs.map((d) => d.data() as AuditLogRecord));
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'audit_logs');
      },
    );

    return () => unsubscribe();
  }, [firebaseUser?.uid, profile, canReadAll]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return logs.filter((l) => {
      if (severityFilter !== 'all' && l.severity !== severityFilter) return false;
      if (resourceFilter !== 'all' && l.resourceType !== resourceFilter) return false;
      if (!q) return true;
      return (
        l.actionType.toLowerCase().includes(q) ||
        l.summary.toLowerCase().includes(q) ||
        l.resourceId.toLowerCase().includes(q) ||
        l.actorUid.toLowerCase().includes(q)
      );
    });
  }, [logs, searchQuery, severityFilter, resourceFilter]);

  const handleExportCsv = async () => {
    if (!profile) return;
    exportAuditLogsCsv(filteredLogs);
    await recordAuditLog({
      actorRole: profile.role,
      actionType: 'REPORT_EXPORTED',
      resourceType: 'report',
      resourceId: 'audit_csv',
      summary: `Exported CSV compliance archive (${filteredLogs.length} audit entries)`,
      severity: 'info',
    });
  };

  const handleExportJson = async () => {
    if (!profile) return;
    exportAuditLogsJson(filteredLogs);
    await recordAuditLog({
      actorRole: profile.role,
      actionType: 'REPORT_EXPORTED',
      resourceType: 'report',
      resourceId: 'audit_json',
      summary: `Exported JSON compliance archive (${filteredLogs.length} audit entries)`,
      severity: 'info',
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-xl font-bold text-slate-900">
            {canReadAll ? 'System Compliance & Audit Trail' : 'My Session Activity Trail'}
          </h2>
          <p className="text-sm text-slate-600">
            Append-only, tamper-resistant log of authentication, role assignments,
            permission updates, and record actions.
          </p>
        </div>

        {canExport && filteredLogs.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileJson className="w-3.5 h-3.5" />
              Export JSON
            </button>
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="bg-white/90 backdrop-blur-md border border-slate-200/80 rounded-xl p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search action type, summary, actor UID, or resource ID..."
              className="w-full min-h-[40px] pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>

          <select
            value={resourceFilter}
            onChange={(e) => setResourceFilter(e.target.value)}
            aria-label="Filter by resource type"
            className="min-h-[40px] px-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
          >
            <option value="all">All Resources</option>
            <option value="auth">Authentication</option>
            <option value="user">User Accounts</option>
            <option value="role">RBAC Roles</option>
            <option value="complaint">Concerns &amp; Cases</option>
            <option value="report">Reports</option>
          </select>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['all', 'info', 'warning', 'critical'] as const).map((sev) => (
              <button
                key={sev}
                type="button"
                onClick={() => setSeverityFilter(sev)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  severityFilter === sev
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {sev}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Audit Trail Table & Mobile List */}
      <div className="bg-white/90 backdrop-blur-md border border-slate-200/80 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-11 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : filteredLogs.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <ShieldCheck className="w-6 h-6 text-slate-400 mx-auto" />
            <p className="font-display text-base font-semibold text-slate-900">
              No audit events match the filter
            </p>
            <p className="text-sm text-slate-500">
              Every login, logout, concern update, and RBAC edit appears here automatically.
            </p>
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Timestamp</th>
                    <th className="py-3 px-4">Action</th>
                    <th className="py-3 px-4">Actor Role</th>
                    <th className="py-3 px-4">Resource</th>
                    <th className="py-3 px-4">Summary</th>
                    <th className="py-3 px-4 text-right">Severity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {filteredLogs.map((l) => {
                    const expanded = expandedId === l.id;
                    return (
                      <Fragment key={l.id}>
                        <tr
                          onClick={() => setExpandedId(expanded ? null : l.id)}
                          className="hover:bg-slate-50 cursor-pointer"
                        >
                          <td className="py-3 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                            {formatTimestamp(l.timestamp)}
                          </td>
                          <td className="py-3 px-4 font-mono font-semibold text-slate-800 whitespace-nowrap">
                            {l.actionType}
                          </td>
                          <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                            {DEFAULT_ROLE_CATALOG[l.actorRole]?.label || l.actorRole}
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-500 whitespace-nowrap">
                            {l.resourceType}/{l.resourceId.slice(0, 12)}
                          </td>
                          <td className="py-3 px-4 text-slate-700 max-w-md truncate">
                            {l.summary}
                          </td>
                          <td
                            className={`py-3 px-4 text-right capitalize whitespace-nowrap ${severityLabelStyle(
                              l.severity,
                            )}`}
                          >
                            {l.severity}
                          </td>
                        </tr>
                        {expanded && (
                          <tr className="bg-slate-50/70">
                            <td colSpan={6} className="px-4 py-3 text-xs space-y-2">
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div>
                                  <span className="text-slate-400 block">Actor UID</span>
                                  <span className="font-mono text-slate-800 break-all">
                                    {l.actorUid}
                                  </span>
                                </div>
                                <div>
                                  <span className="text-slate-400 block">Previous State</span>
                                  <span className="font-mono text-slate-700">
                                    {l.previousState || 'N/A'}
                                  </span>
                                </div>
                                <div>
                                  <span className="text-slate-400 block">New State</span>
                                  <span className="font-mono text-slate-700">
                                    {l.newState || 'N/A'}
                                  </span>
                                </div>
                              </div>
                              {l.userAgent && (
                                <p className="font-mono text-[11px] text-slate-400 truncate">
                                  Client: {l.userAgent}
                                </p>
                              )}
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile List */}
            <div className="md:hidden divide-y divide-slate-200">
              {filteredLogs.map((l) => (
                <div key={l.id} className="p-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-semibold text-slate-800">
                      {l.actionType}
                    </span>
                    <span className={`capitalize ${severityLabelStyle(l.severity)}`}>
                      {l.severity}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">{l.summary}</p>
                  <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500 font-mono tabular-nums">
                    <span>{DEFAULT_ROLE_CATALOG[l.actorRole]?.label}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatTimestamp(l.timestamp)}</span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
