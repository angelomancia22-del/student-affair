import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  AuditActionType,
  AuditResourceType,
  AuditSeverity,
  RoleId,
} from '../types/rbac';

export function generateSafeId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'id';
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 14);
  return `${cleanPrefix}_${Date.now()}_${rand}`.slice(0, 120);
}

export function clampText(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

export function maskEmailAddress(email: string): string {
  const trimmed = email.trim();
  const atIdx = trimmed.indexOf('@');
  if (atIdx <= 1) {
    return 'account@portal.edu';
  }
  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx + 1);
  const visible = local.slice(0, 2);
  return `${visible}***@${domain}`.slice(0, 120);
}

export function getDeviceSummary(): string {
  if (typeof navigator === 'undefined') return 'Web Client';
  const ua = navigator.userAgent;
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

  return `${browser} · ${os}`.slice(0, 120);
}

export interface RecordAuditParams {
  actorRole: RoleId;
  actionType: AuditActionType;
  resourceType: AuditResourceType;
  resourceId: string;
  summary: string;
  previousState?: string;
  newState?: string;
  severity?: AuditSeverity;
}

export async function recordAuditLog(params: RecordAuditParams): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;

  const id = generateSafeId('aud');
  const safeResourceId = params.resourceId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) || 'system';
  const userAgent =
    typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 230) : 'server';

  const payload: Record<string, unknown> = {
    id,
    actorUid: uid,
    actorRole: params.actorRole,
    actionType: params.actionType,
    resourceType: params.resourceType,
    resourceId: safeResourceId,
    summary: clampText(params.summary, 400) || 'System action recorded',
    severity: params.severity ?? 'info',
    userAgent,
    timestamp: serverTimestamp(),
  };

  if (params.previousState) {
    payload.previousState = clampText(params.previousState, 400);
  }
  if (params.newState) {
    payload.newState = clampText(params.newState, 400);
  }

  try {
    await setDoc(doc(db, 'audit_logs', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `audit_logs/${id}`);
  }
}
