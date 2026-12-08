import { AuditLogRecord, ComplaintRecord } from '../types/rbac';

function escapeCsvField(val: unknown): string {
  const str = val === null || val === undefined ? '' : String(val);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatTimestamp(ts?: string | null): string {
  if (!ts) return 'Pending';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return 'Pending';
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatShortTime(ts?: string | null): string {
  if (!ts) return 'Just now';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return 'Just now';
  return d.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function exportComplaintsCsv(complaints: ComplaintRecord[]) {
  const headers = [
    'Reference Code',
    'Title',
    'Category',
    'Priority',
    'Status',
    'Confidential',
    'Assigned Office',
    'Account Ref',
    'Resolution Note',
    'Created At',
    'Updated At',
  ];
  const rows = complaints.map((c) => [
    c.referenceCode,
    c.title,
    c.category,
    c.priority,
    c.status,
    c.isConfidential ? 'Yes' : 'No',
    c.assignedOffice,
    c.isConfidential ? 'Confidential' : c.authorEmailMasked,
    c.resolutionNote || '',
    formatTimestamp(c.createdAt),
    formatTimestamp(c.updatedAt),
  ]);
  const csv = [
    headers.map(escapeCsvField).join(','),
    ...rows.map((r) => r.map(escapeCsvField).join(',')),
  ].join('\n');

  const dateStamp = new Date().toISOString().slice(0, 10);
  triggerDownload(`complaints-report-${dateStamp}.csv`, csv, 'text/csv;charset=utf-8;');
}

export function exportAuditLogsCsv(logs: AuditLogRecord[]) {
  const headers = [
    'Log ID',
    'Timestamp',
    'Actor UID',
    'Actor Role',
    'Action Type',
    'Resource Type',
    'Resource ID',
    'Severity',
    'Summary',
    'Previous State',
    'New State',
  ];
  const rows = logs.map((l) => [
    l.id,
    formatTimestamp(l.timestamp),
    l.actorUid,
    l.actorRole,
    l.actionType,
    l.resourceType,
    l.resourceId,
    l.severity,
    l.summary,
    l.previousState || '',
    l.newState || '',
  ]);
  const csv = [
    headers.map(escapeCsvField).join(','),
    ...rows.map((r) => r.map(escapeCsvField).join(',')),
  ].join('\n');

  const dateStamp = new Date().toISOString().slice(0, 10);
  triggerDownload(`audit-trail-${dateStamp}.csv`, csv, 'text/csv;charset=utf-8;');
}

export function exportAuditLogsJson(logs: AuditLogRecord[]) {
  const serializable = logs.map((l) => ({
    ...l,
    timestamp: formatTimestamp(l.timestamp),
  }));
  const dateStamp = new Date().toISOString().slice(0, 10);
  triggerDownload(
    `audit-trail-${dateStamp}.json`,
    JSON.stringify(serializable, null, 2),
    'application/json;charset=utf-8;',
  );
}
